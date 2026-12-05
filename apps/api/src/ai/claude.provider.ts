/**
 * Claude implementation of LlmProvider, using the Anthropic Messages API.
 *
 * Tool-calling loop for one customer turn:
 *   1. messages.create(system + history + tools)
 *   2. If the reply contains tool_use blocks, the orchestrator runs them and
 *      calls continue(), which appends the assistant reply (unchanged, so
 *      thinking blocks are preserved) and one user message with every
 *      tool_result, then calls the model again.
 *   3. Repeat until the model answers with text.
 *
 * The Messages API is stateless, so the running message list travels in
 * LlmStep.state between start() and continue().
 *
 * Anthropic has no embeddings endpoint, so knowledge search uses the
 * embedder passed in: OpenAI when its key is set, otherwise the built-in
 * hashed bag-of-words embeddings from SimulatedProvider.
 */
import Anthropic from "@anthropic-ai/sdk";
import type { LlmProvider, LlmRequest, LlmStep, ToolCall, ToolDefinition } from "./llm.types.js";
import { SimulatedProvider } from "./simulated.provider.js";

type Effort = "low" | "medium" | "high" | "xhigh" | "max";

const REFUSAL_TEXT = "Sorry, I can't help with that here. I can pass you to a member of our team if you like.";

export class ClaudeProvider implements LlmProvider {
  readonly name = "claude";

  get embeddings() {
    return this.embedder.embeddings;
  }
  private readonly client: Anthropic;

  constructor(
    apiKey: string,
    private readonly defaultModel: string,
    private readonly effort: Effort,
    private readonly embedder: Pick<LlmProvider, "embed" | "embeddings"> = new SimulatedProvider(),
  ) {
    this.client = new Anthropic({ apiKey, maxRetries: 2, timeout: 60_000 });
  }

  async start(req: LlmRequest): Promise<LlmStep> {
    const messages: Anthropic.MessageParam[] = req.history.map((t) => ({ role: t.role, content: t.content }));
    return this.step(req, messages);
  }

  async continue(
    req: LlmRequest,
    previous: LlmStep,
    results: { callId: string; output: string }[],
  ): Promise<LlmStep> {
    const messages = [...((previous.state as Anthropic.MessageParam[] | undefined) ?? [])];
    // All tool results for one assistant turn go back in a single user message.
    messages.push({
      role: "user",
      content: results.map(
        (r): Anthropic.ToolResultBlockParam => ({ type: "tool_result", tool_use_id: r.callId, content: r.output }),
      ),
    });
    return this.step(req, messages);
  }

  async complete(instructions: string, input: string, model?: string): Promise<string> {
    const response = await this.client.messages.create({
      model: this.pickModel(model),
      max_tokens: 4000,
      output_config: { effort: this.effort },
      system: instructions,
      messages: [{ role: "user", content: input }],
    });
    if (response.stop_reason === "refusal") return "";
    return textOf(response);
  }

  async embed(texts: string[]): Promise<number[][]> {
    return this.embedder.embed(texts);
  }

  private async step(req: LlmRequest, messages: Anthropic.MessageParam[]): Promise<LlmStep> {
    const response = await this.client.messages.create({
      model: this.pickModel(req.model),
      max_tokens: 8000,
      output_config: { effort: this.effort },
      system: req.instructions,
      messages,
      tools: req.tools.map(toClaudeTool),
    });

    const tokens = response.usage.input_tokens + response.usage.output_tokens;

    if (response.stop_reason === "refusal") {
      return { text: REFUSAL_TEXT, toolCalls: [], tokens };
    }

    const toolCalls: ToolCall[] = [];
    for (const block of response.content) {
      if (block.type === "tool_use") {
        toolCalls.push({ callId: block.id, name: block.name, arguments: (block.input ?? {}) as Record<string, unknown> });
      }
    }

    return {
      text: toolCalls.length ? "" : textOf(response),
      toolCalls,
      // Keep the full assistant content (thinking + tool_use) for the next call.
      state: [...messages, { role: "assistant", content: response.content }],
      tokens,
    };
  }

  /** Agents may carry an OpenAI model override from before; only accept Claude ids. */
  private pickModel(model?: string): string {
    return model?.startsWith("claude-") ? model : this.defaultModel;
  }
}

function toClaudeTool(t: ToolDefinition): Anthropic.Tool {
  return {
    name: t.name,
    description: t.description,
    input_schema: t.parameters as Anthropic.Tool.InputSchema,
  };
}

function textOf(response: Anthropic.Message): string {
  return response.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
}
