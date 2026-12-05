/**
 * Provider-neutral types for the language model layer.
 *
 * The orchestrator only talks to the `LlmProvider` interface, so the OpenAI
 * implementation can be swapped (another vendor, a mock in tests) without
 * touching the conversation logic.
 */

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export interface ToolDefinition {
  name: string;
  description: string;
  /** JSON Schema for the arguments. */
  parameters: Record<string, unknown>;
}

export interface ToolCall {
  callId: string;
  name: string;
  /** Parsed JSON arguments. */
  arguments: Record<string, unknown>;
}

export interface LlmStep {
  /** Final text, if the model answered instead of calling tools. */
  text: string;
  toolCalls: ToolCall[];
  /** Opaque handle to continue the same turn after tool results. */
  continuationId?: string;
  /** Provider-private state carried into continue() (e.g. the running message list). */
  state?: unknown;
  tokens: number;
}

export interface LlmRequest {
  model?: string;
  instructions: string;
  history: ChatTurn[];
  tools: ToolDefinition[];
}

export interface LlmProvider {
  readonly name: string;
  /** "real" = semantic embeddings (OpenAI); "simulated" = hashed bag of words. */
  readonly embeddings: "real" | "simulated";
  /** First model call for a turn. */
  start(req: LlmRequest): Promise<LlmStep>;
  /** Send tool results back and get the next step. */
  continue(
    req: LlmRequest,
    previous: LlmStep,
    results: { callId: string; output: string }[],
  ): Promise<LlmStep>;
  /** Plain one-shot completion (summaries). */
  complete(instructions: string, input: string, model?: string): Promise<string>;
  /** Text embeddings for knowledge search. */
  embed(texts: string[]): Promise<number[][]>;
}

export const LLM_PROVIDER = Symbol("LLM_PROVIDER");
