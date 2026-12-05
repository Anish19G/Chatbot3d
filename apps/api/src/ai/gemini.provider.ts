/**
 * Google Gemini implementation of LlmProvider, using the Gemini REST API
 * (generateContent + batchEmbedContents). Has a free tier in Google AI
 * Studio, so it suits testing; free-tier prompts may be used by Google to
 * improve its products, so use a paid key for real customer conversations.
 *
 * Tool-calling loop for one customer turn:
 *   1. generateContent(system + history + tools)
 *   2. If the reply has functionCall parts, the orchestrator runs them and
 *      calls continue(), which appends the model's content unchanged (it
 *      carries thought signatures Gemini requires back) and one user turn
 *      with every functionResponse, then calls the model again.
 *   3. Repeat until the model answers with text.
 */
import type { LlmProvider, LlmRequest, LlmStep, ToolCall, ToolDefinition } from "./llm.types.js";
import { EMBEDDING_DIMENSIONS } from "../db/schema.js";

const BASE = "https://generativelanguage.googleapis.com/v1beta";
const BLOCKED_TEXT = "Sorry, I can't help with that here. I can pass you to a member of our team if you like.";

interface Part {
  text?: string;
  thought?: boolean;
  functionCall?: { id?: string; name: string; args?: Record<string, unknown> };
  functionResponse?: { id?: string; name: string; response: Record<string, unknown> };
  [key: string]: unknown;
}
interface Content {
  role: "user" | "model";
  parts: Part[];
}
interface GenerateResponse {
  candidates?: { content?: Content; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { totalTokenCount?: number };
}

export class GeminiProvider implements LlmProvider {
  readonly name = "gemini";
  readonly embeddings = "real" as const;

  constructor(
    private readonly apiKey: string,
    private readonly defaultModel: string,
    private readonly embeddingModel: string,
  ) {}

  async start(req: LlmRequest): Promise<LlmStep> {
    const contents: Content[] = req.history.map((t) => ({
      role: t.role === "assistant" ? "model" : "user",
      parts: [{ text: t.content }],
    }));
    return this.step(req, contents);
  }

  async continue(
    req: LlmRequest,
    previous: LlmStep,
    results: { callId: string; output: string }[],
  ): Promise<LlmStep> {
    const contents = [...((previous.state as Content[] | undefined) ?? [])];
    const nameOf = new Map(previous.toolCalls.map((c) => [c.callId, c.name]));
    contents.push({
      role: "user",
      parts: results.map((r) => ({
        functionResponse: {
          ...(r.callId.startsWith("gem_") ? {} : { id: r.callId }),
          name: nameOf.get(r.callId) ?? "",
          response: { result: r.output },
        },
      })),
    });
    return this.step(req, contents);
  }

  async complete(instructions: string, input: string, model?: string): Promise<string> {
    const res = await this.generate(this.pickModel(model), {
      systemInstruction: { parts: [{ text: instructions }] },
      contents: [{ role: "user", parts: [{ text: input }] }],
    });
    return textOf(res.candidates?.[0]?.content);
  }

  async embed(texts: string[]): Promise<number[][]> {
    if (!texts.length) return [];
    const model = `models/${this.embeddingModel}`;
    const res = await this.post<{ embeddings: { values: number[] }[] }>(`${model}:batchEmbedContents`, {
      requests: texts.map((text) => ({
        model,
        content: { parts: [{ text }] },
        outputDimensionality: EMBEDDING_DIMENSIONS,
      })),
    });
    return res.embeddings.map((e) => e.values);
  }

  private async step(req: LlmRequest, contents: Content[]): Promise<LlmStep> {
    const res = await this.generate(this.pickModel(req.model), {
      systemInstruction: { parts: [{ text: req.instructions }] },
      contents,
      ...(req.tools.length ? { tools: [{ functionDeclarations: req.tools.map(toGeminiTool) }] } : {}),
    });
    const tokens = res.usageMetadata?.totalTokenCount ?? 0;
    const candidate = res.candidates?.[0];
    if (!candidate?.content || res.promptFeedback?.blockReason) {
      return { text: BLOCKED_TEXT, toolCalls: [], tokens };
    }

    const toolCalls: ToolCall[] = [];
    candidate.content.parts.forEach((p, i) => {
      if (p.functionCall) {
        toolCalls.push({
          // Older models omit ids; make one so results can be matched up.
          callId: p.functionCall.id ?? `gem_${i}_${p.functionCall.name}`,
          name: p.functionCall.name,
          arguments: p.functionCall.args ?? {},
        });
      }
    });

    return {
      text: toolCalls.length ? "" : textOf(candidate.content) || BLOCKED_TEXT,
      toolCalls,
      state: [...contents, { role: "model", parts: candidate.content.parts }],
      tokens,
    };
  }

  private generate(model: string, body: Record<string, unknown>) {
    return this.post<GenerateResponse>(`models/${model}:generateContent`, body);
  }

  /** POST with up to 3 retries on rate limits (429) and server errors. */
  private async post<T>(path: string, body: unknown): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`${BASE}/${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": this.apiKey },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(60_000),
      });
      if (res.ok) return (await res.json()) as T;
      const retryable = res.status === 429 || res.status >= 500;
      if (!retryable || attempt >= 3) {
        const detail = await res.text().catch(() => "");
        throw new Error(`Gemini ${res.status}: ${detail.slice(0, 300)}`);
      }
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
    }
  }

  /** Agents may carry a model override from another provider; only accept Gemini ids. */
  private pickModel(model?: string): string {
    return model?.startsWith("gemini-") ? model : this.defaultModel;
  }
}

function toGeminiTool(t: ToolDefinition) {
  // parametersJsonSchema takes standard JSON Schema as-is.
  return { name: t.name, description: t.description, parametersJsonSchema: t.parameters };
}

function textOf(content?: Content): string {
  return (content?.parts ?? [])
    .filter((p) => p.text && !p.thought)
    .map((p) => p.text)
    .join("")
    .trim();
}
