"use client";

/**
 * useChat — the website chatbot, connected to the Aura platform.
 *
 *  1. Starts a web chat session (POST /public/webchat/:key/sessions) and
 *     keeps the visitor id in localStorage, so a reload continues the chat.
 *  2. Sends each message to the platform (POST .../messages). The platform's
 *     AI agent answers using the business's knowledge base and tools.
 *  3. When the AI hands over to a person, it polls (GET .../messages) for
 *     replies from the team written in the dashboard inbox.
 *  4. If the API can't be reached, it switches to offline scripted replies.
 *
 * Shared by the floating widget and the "Talk to it yourself" section;
 * each passes its own storage slot so they are separate conversations.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { webchatUrl } from "@/lib/platform";
import { scrollState } from "@/lib/scrollState";
import { fallbackReply } from "./fallback";

export type Msg = {
  id: string;
  role: "user" | "assistant";
  /** Who wrote an assistant message: the AI or a team member. */
  author?: "ai" | "human" | "system";
  content: string;
  handover?: boolean;
};

export type ChatMode = "unknown" | "ai" | "offline";
type ConvStatus = "ai_active" | "handover" | "human_active" | "closed";

const DEFAULT_GREETING = "Hi, I'm Ava from Aura. I can explain how Aura answers your business's calls and messages, and how to connect it. What kind of business do you run?";
const POLL_MS = 3000;

let counter = 0;
const localId = () => `local-${Date.now()}-${counter++}`;

function readVisitor(slot: string): string | undefined {
  try {
    return localStorage.getItem(`aura-site:${slot}`) ?? undefined;
  } catch {
    return undefined;
  }
}
function writeVisitor(slot: string, id: string | undefined) {
  try {
    if (id) localStorage.setItem(`aura-site:${slot}`, id);
    else localStorage.removeItem(`aura-site:${slot}`);
  } catch {
    /* storage unavailable: chat still works for this page view */
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(webchatUrl(path), {
    ...init,
    headers: { "Content-Type": "application/json" },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error((data as { message?: string }).message ?? `HTTP ${res.status}`) as Error & { status: number };
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export function useChat(slot: string) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<ChatMode>("unknown");
  const [status, setStatus] = useState<ConvStatus>("ai_active");

  const visitorRef = useRef<string | undefined>(undefined);
  const lastAtRef = useRef<string | undefined>(undefined);
  const seenRef = useRef(new Set<string>());

  /* ---------- session start ---------- */
  const start = useCallback(
    async (fresh = false) => {
      if (fresh) writeVisitor(slot, undefined);
      lastAtRef.current = new Date().toISOString();
      seenRef.current.clear();
      setStatus("ai_active");
      try {
        const s = await call<{ visitorId: string; greeting: string }>("/sessions", {
          method: "POST",
          body: JSON.stringify(readVisitor(slot) ? { visitorId: readVisitor(slot) } : {}),
        });
        visitorRef.current = s.visitorId;
        writeVisitor(slot, s.visitorId);
        setMode("ai");
        setMessages([{ id: localId(), role: "assistant", author: "ai", content: s.greeting }]);
      } catch {
        setMode("offline");
        setMessages([{ id: localId(), role: "assistant", author: "ai", content: DEFAULT_GREETING }]);
      }
    },
    [slot],
  );

  useEffect(() => {
    start();
  }, [start]);

  /* ---------- poll for team replies after a handover ---------- */
  useEffect(() => {
    if (mode !== "ai" || (status !== "handover" && status !== "human_active")) return;
    let stopped = false;
    const tick = async () => {
      if (stopped || !visitorRef.current) return;
      try {
        const qs = new URLSearchParams({ visitorId: visitorRef.current, ...(lastAtRef.current ? { after: lastAtRef.current } : {}) });
        const r = await call<{ conversationStatus?: ConvStatus; messages: { id: string; author: string; body: string; createdAt: string }[] }>(
          `/messages?${qs}`,
        );
        const fresh = r.messages.filter((m) => !seenRef.current.has(m.id));
        fresh.forEach((m) => seenRef.current.add(m.id));
        const fromTeam = fresh.filter((m) => m.author === "human" || m.author === "system");
        if (fromTeam.length) {
          setMessages((list) => [
            ...list,
            ...fromTeam.map((m) => ({
              id: m.id,
              role: "assistant" as const,
              author: m.author as "human" | "system",
              content: m.body,
            })),
          ]);
          scrollState.pulse += 1;
        }
        if (r.messages.length) lastAtRef.current = r.messages[r.messages.length - 1].createdAt;
        if (r.conversationStatus) setStatus(r.conversationStatus);
      } catch {
        /* temporary network issue: try again next tick */
      }
      if (!stopped) timer = window.setTimeout(tick, POLL_MS);
    };
    let timer = window.setTimeout(tick, POLL_MS);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [mode, status]);

  /* ---------- send ---------- */
  const send = useCallback(
    async (text: string) => {
      const clean = text.trim().slice(0, 1000);
      if (!clean || busy) return;
      const replyId = localId();
      setMessages((m) => [
        ...m,
        { id: localId(), role: "user", content: clean },
        { id: replyId, role: "assistant", author: "ai", content: "" },
      ]);
      setBusy(true);

      const finish = (content: string, handover = false, author: Msg["author"] = "ai") => {
        setMessages((list) =>
          content
            ? list.map((m) => (m.id === replyId ? { ...m, content, handover, author } : m))
            : list.filter((m) => m.id !== replyId),
        );
        scrollState.pulse += 1; // make the 3D core react
      };

      try {
        if (mode === "offline" || !visitorRef.current) throw new Error("offline");
        const r = await call<{ conversationStatus: ConvStatus; reply: { id: string; body: string; createdAt: string } | null }>(
          "/messages",
          { method: "POST", body: JSON.stringify({ visitorId: visitorRef.current, text: clean }) },
        );
        if (r.reply) {
          seenRef.current.add(r.reply.id);
          lastAtRef.current = r.reply.createdAt;
        }
        const handedOver = r.conversationStatus === "handover";
        if (r.reply) finish(r.reply.body, handedOver);
        else if (r.conversationStatus !== "ai_active") finish("", false);
        else finish("Sorry, I didn't catch that. Could you rephrase?");
        setStatus(r.conversationStatus);
      } catch (err) {
        if ((err as { status?: number }).status === 429) {
          finish("You're sending messages quickly. Please wait a moment and try again.", false, "system");
        } else {
          setMode("offline");
          await new Promise((res) => setTimeout(res, 500));
          const f = fallbackReply(clean);
          finish(f.text, f.handover);
        }
      } finally {
        setBusy(false);
      }
    },
    [busy, mode],
  );

  const reset = useCallback(() => {
    start(true);
  }, [start]);

  return { messages, send, busy, mode, status, reset };
}
