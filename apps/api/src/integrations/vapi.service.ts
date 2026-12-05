/**
 * Vapi: real-time voice AI for phone calls.
 *
 * Vapi runs the live audio loop (speech-to-text -> LLM -> text-to-speech with
 * human-like voices, interruption handling, turn-taking). Our API stays in
 * control of *what* the assistant knows and does:
 *   - assistant-request: we return the assistant config per inbound call,
 *     built from the tenant's agent (prompt, voice, tools).
 *   - tool-calls: Vapi forwards function calls to us; we run the same tools
 *     as the text channels (knowledge search, bookings, handover).
 *   - end-of-call-report: we store transcript, summary, recording and cost.
 */
import { Inject, Injectable, Logger } from "@nestjs/common";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { ENV, type Env } from "../config/env.js";
import type { Agent } from "../db/schema.js";
import { TOOL_DEFINITIONS } from "../ai/tools.js";

const VAPI_API = "https://api.vapi.ai";

export interface VapiAssistantInput {
  agent: Agent;
  instructions: string;
  firstMessage: string;
  metadata: Record<string, string>;
}

@Injectable()
export class VapiService {
  private readonly logger = new Logger(VapiService.name);

  constructor(@Inject(ENV) private readonly env: Env) {
    if (!env.vapi.apiKey) this.logger.warn("VAPI_API_KEY not set: outbound calls are simulated.");
  }

  get simulated() {
    return !this.env.vapi.apiKey;
  }

  /** Transient assistant definition sent to Vapi for one call. */
  buildAssistant({ agent, instructions, firstMessage, metadata }: VapiAssistantInput) {
    const tools: Record<string, unknown>[] = TOOL_DEFINITIONS.filter((t) => t.name !== "handover_to_human").map(
      (t) => ({
        type: "function",
        function: { name: t.name, description: t.description, parameters: t.parameters },
      }),
    );
    // On calls, a handover is a live transfer when the business has a number for it.
    if (agent.transferPhone) {
      tools.push({
        type: "transferCall",
        destinations: [
          {
            type: "number",
            number: agent.transferPhone,
            message: "Sure, I'll put you through to the team now. One moment.",
          },
        ],
      });
    } else {
      const handover = TOOL_DEFINITIONS.find((t) => t.name === "handover_to_human")!;
      tools.push({
        type: "function",
        function: { name: handover.name, description: handover.description, parameters: handover.parameters },
      });
    }

    return {
      name: agent.name.slice(0, 40),
      firstMessage,
      model: {
        provider: "openai",
        model: agent.model ?? this.env.vapi.model,
        temperature: 0.6,
        messages: [{ role: "system", content: instructions }],
        tools,
      },
      voice: { provider: agent.voiceProvider, voiceId: agent.voiceId },
      transcriber: { provider: "deepgram", model: "nova-3", language: agent.language.split("-")[0] },
      serverMessages: ["status-update", "tool-calls", "end-of-call-report"],
      server: {
        url: `${this.env.publicApiUrl}/webhooks/vapi`,
        // Proves webhooks come from Vapi: a Vapi credential if configured,
        // otherwise the shared secret sent as a header on every request.
        ...(this.env.vapi.credentialId
          ? { credentialId: this.env.vapi.credentialId }
          : this.env.vapi.webhookSecret
            ? { headers: { "X-Vapi-Secret": this.env.vapi.webhookSecret } }
            : {}),
      },
      metadata,
    };
  }

  /** Saves an assistant on Vapi (keeps the webhook secret server-side). Returns its id. */
  async createAssistant(assistant: Record<string, unknown>): Promise<string> {
    const res = await fetch(`${VAPI_API}/assistant`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.env.vapi.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(assistant),
      signal: AbortSignal.timeout(20_000),
    });
    const body = (await res.json().catch(() => ({}))) as { id?: string; message?: unknown };
    if (!res.ok || !body.id) throw new Error(`Vapi assistant create failed (${res.status}): ${JSON.stringify(body.message ?? body)}`);
    return body.id;
  }

  async deleteAssistant(id: string) {
    await fetch(`${VAPI_API}/assistant/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${this.env.vapi.apiKey}` },
      signal: AbortSignal.timeout(20_000),
    }).catch(() => undefined);
  }

  /** Fetches one call from Vapi (status, analysis, artifact). */
  async getCall(id: string): Promise<Record<string, unknown> | null> {
    if (!this.env.vapi.apiKey) return null;
    const res = await fetch(`${VAPI_API}/call/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${this.env.vapi.apiKey}` },
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error(`Vapi GET /call failed (${res.status})`);
    return (await res.json()) as Record<string, unknown>;
  }

  /** Starts an outbound phone call. Returns Vapi's call id. */
  async createOutboundCall(input: {
    phoneNumberId: string;
    customerNumber: string;
    customerName?: string | null;
    assistant: Record<string, unknown>;
  }): Promise<{ id: string; simulated: boolean }> {
    if (!this.env.vapi.apiKey) {
      const id = `sim-call-${randomUUID()}`;
      this.logger.log(`[simulated call] ${id} -> ${input.customerNumber}`);
      return { id, simulated: true };
    }
    const res = await fetch(`${VAPI_API}/call`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.env.vapi.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        phoneNumberId: input.phoneNumberId,
        customer: { number: input.customerNumber, ...(input.customerName ? { name: input.customerName } : {}) },
        assistant: input.assistant,
      }),
    });
    const body = (await res.json().catch(() => ({}))) as { id?: string; message?: unknown };
    if (!res.ok || !body.id) {
      throw new Error(`Vapi call failed (${res.status}): ${JSON.stringify(body.message ?? body)}`);
    }
    return { id: body.id, simulated: false };
  }

  /**
   * Checks the shared secret Vapi sends (Authorization: Bearer <secret> or the
   * legacy X-Vapi-Secret header). Open in development if no secret is set.
   */
  isAuthorized(headers: Record<string, string | string[] | undefined>): boolean {
    const expected = this.env.vapi.webhookSecret;
    if (!expected) return this.env.nodeEnv !== "production";
    const auth = headers["authorization"];
    const raw = typeof auth === "string" ? auth.replace(/^Bearer\s+/i, "") : headers["x-vapi-secret"];
    const token = typeof raw === "string" ? raw : "";
    const a = Buffer.from(token);
    const b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
  }
}
