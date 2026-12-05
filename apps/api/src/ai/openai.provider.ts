/**
 * OpenAI implementation of LlmProvider, using the Responses API.
 *
 * Tool-calling loop for one customer turn:
 *   1. responses.create(instructions + history + tools)
 *   2. If the output contains function_call items, the orchestrator runs them
 *      and calls continue(), which sends function_call_output items with
 *      previous_response_id so the model keeps its reasoning context.
 *   3. Repeat until the model returns text.
 */
import OpenAI from "openai";
import type { ChatTurn, LlmProvider, LlmRequest, LlmStep, ToolCall, ToolDefinition } from "./llm.types.js";

export class OpenAiProvider implements LlmProvider {
  readonly name = "openai";
  readonly embeddings = "real" as const;
  private readonly client: OpenAI;

  constructor(
    apiKey: string,
    private readonly defaultModel: string,
    private readonly embeddingModel: string,
  ) {
    this.client = new OpenAI({ apiKey, maxRetries: 2, timeout: 30_000 });
  }

  async start(req: LlmRequest): Promise<LlmStep> {
    const response = await this.client.responses.create({
      model: req.model ?? this.defaultModel,
      instructions: req.instructions,
      input: req.history.map((t: ChatTurn) => ({ role: t.role, content: t.content })),
      tools: req.tools.map(toOpenAiTool),
      parallel_tool_calls: true,
    });
    return toStep(response);
  }

  async continue(
    req: LlmRequest,
    previous: LlmStep,
    results: { callId: string; output: string }[],
  ): Promise<LlmStep> {
    const response = await this.client.responses.create({
      model: req.model ?? this.defaultModel,
      instructions: req.instructions,
      previous_response_id: previous.continuationId,
      input: results.map((r) => ({ type: "function_call_output" as const, call_id: r.callId, output: r.output })),
      tools: req.tools.map(toOpenAiTool),
    });
    return toStep(response);
  }

  async complete(instructions: string, input: string, model?: string): Promise<string> {
    const response = await this.client.responses.create({
      model: model ?? this.defaultModel,
      instructions,
      input,
    });
    return response.output_text.trim();
  }

  async embed(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];
    const res = await this.client.embeddings.create({ model: this.embeddingModel, input: texts });
    return res.data.sort((a, b) => a.index - b.index).map((d) => d.embedding);
  }
}

function toOpenAiTool(t: ToolDefinition) {
  return {
    type: "function" as const,
    name: t.name,
    description: t.description,
    parameters: t.parameters,
    strict: true,
  };
}

function toStep(response: OpenAI.Responses.Response): LlmStep {
  const toolCalls: ToolCall[] = [];
  for (const item of response.output) {
    if (item.type === "function_call") {
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(item.arguments || "{}");
      } catch {
        args = {};
      }
      toolCalls.push({ callId: item.call_id, name: item.name, arguments: args });
    }
  }
  return {
    text: response.output_text?.trim() ?? "",
    toolCalls,
    continuationId: response.id,
    tokens: response.usage?.total_tokens ?? 0,
  };
}
