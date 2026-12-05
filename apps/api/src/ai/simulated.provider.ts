/**
 * SimulatedProvider — a deterministic stand-in for OpenAI.
 *
 * Used automatically when OPENAI_API_KEY is not set (local development,
 * demos, automated tests). It exercises the same tool-calling path as the
 * real model: it calls search_knowledge, create_booking_request and
 * handover_to_human based on simple keyword rules, then answers from the
 * tool results. Embeddings are a hashed bag of words, so knowledge search
 * still finds documents that share words with the question.
 */
import { createHash } from "node:crypto";
import { EMBEDDING_DIMENSIONS } from "../db/schema.js";
import type { LlmProvider, LlmRequest, LlmStep } from "./llm.types.js";

const PHONE_RE = /(\+?\d[\d\s-]{7,}\d)/;

export class SimulatedProvider implements LlmProvider {
  readonly name = "simulated";
  readonly embeddings = "simulated" as const;

  async start(req: LlmRequest): Promise<LlmStep> {
    const last = [...req.history].reverse().find((t) => t.role === "user")?.content ?? "";
    const q = last.toLowerCase();
    const has = (name: string) => req.tools.some((t) => t.name === name);

    if (has("handover_to_human") && /(human|person|someone real|staff|manager|complain|angry)/.test(q)) {
      return this.call("handover_to_human", { reason: "Customer asked for a person", urgency: "normal" });
    }
    const phone = last.match(PHONE_RE)?.[1];
    if (has("create_booking_request") && phone) {
      return this.call("create_booking_request", {
        name: last.match(/(?:i'm|i am|name is)\s+([a-z]+(?:\s[a-z]+)?)/i)?.[1] ?? "Customer",
        phone: phone.replace(/[\s-]/g, ""),
        preferred_time: last.match(/(mon|tue|wed|thu|fri|sat|sun)[a-z]*\s*[\w:]*/i)?.[0] ?? "earliest available",
        service: "general",
        notes: "",
      });
    }
    if (has("create_booking_request") && /(book|appointment|reserve|schedule)/.test(q)) {
      return this.text(
        "I'd be happy to book that in. What's your name, best mobile number and a day and time that suits you?",
      );
    }
    if (has("search_knowledge") && q.trim().length > 2) {
      return this.call("search_knowledge", { query: last });
    }
    return this.text("Thanks for reaching out! How can I help you today?");
  }

  async continue(req: LlmRequest, previous: LlmStep, results: { callId: string; output: string }[]): Promise<LlmStep> {
    const tool = previous.toolCalls[0]?.name;
    const output = safeJson(results[0]?.output);
    if (tool === "handover_to_human") {
      return this.text("Of course. I'm passing you to a member of our team now, and they'll pick this up shortly.");
    }
    if (tool === "create_booking_request") {
      return this.text(
        "Thanks, I've sent your booking request to the team. You'll get a confirmation message shortly.",
      );
    }
    if (tool === "search_knowledge") {
      const top = (output?.results as { content: string }[] | undefined)?.[0]?.content;
      const question = [...req.history].reverse().find((t) => t.role === "user")?.content ?? "";
      if (top) return this.text(bestSentences(top, question, 2));
      return this.text("I'm not sure about that one. Would you like me to pass your question to the team?");
    }
    return this.text("Done. Is there anything else I can help with?");
  }

  async complete(_instructions: string, input: string): Promise<string> {
    const lines = input.split("\n").filter((l) => l.trim()).slice(-4);
    return `Summary (simulated): ${lines.join(" ").slice(0, 240)}`;
  }

  async embed(texts: string[]): Promise<number[][]> {
    return texts.map(hashEmbedding);
  }

  private call(name: string, args: Record<string, unknown>): LlmStep {
    return { text: "", toolCalls: [{ callId: `sim_${name}_${Date.now()}`, name, arguments: args }], tokens: 0 };
  }
  private text(text: string): LlmStep {
    return { text, toolCalls: [], tokens: 0 };
  }
}

const STOP = new Set(["the", "a", "an", "is", "are", "do", "you", "your", "what", "how", "i", "to", "of", "and", "for", "on", "in", "at", "can", "we", "it", "my", "me"]);

/** Deterministic "embedding": hashed, normalised bag of words. */
export function hashEmbedding(text: string): number[] {
  const v = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  const words = text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  for (const w of words) {
    if (STOP.has(w)) continue;
    const stem = w.replace(/(ing|es|s)$/, "");
    const h = createHash("md5").update(stem).digest();
    v[h.readUInt32LE(0) % EMBEDDING_DIMENSIONS] += 1;
  }
  const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
  // A tiny constant keeps the vector non-zero (cosine is undefined for zeros).
  return v.map((x) => x / norm + 1e-6);
}

function safeJson(s?: string): Record<string, unknown> | undefined {
  try {
    return s ? JSON.parse(s) : undefined;
  } catch {
    return undefined;
  }
}

/** Picks the sentences that share the most words with the question. */
function bestSentences(text: string, question: string, n: number): string {
  const words = (s: string) =>
    new Set((s.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => !STOP.has(w)).map((w) => w.replace(/(ing|es|s)$/, "")));
  const q = words(question);
  const sentences = (text.split("\n").slice(1).join(" ").match(/[^.!?]+[.!?]+/g) ?? [text]).map((s) => s.trim());
  const scored = sentences.map((s, i) => ({ s, i, score: [...words(s)].filter((w) => q.has(w)).length }));
  const relevant = scored.filter((x) => x.score > 0);
  return (relevant.length ? relevant : scored)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, n)
    .sort((a, b) => a.i - b.i)
    .map((x) => x.s)
    .join(" ");
}
