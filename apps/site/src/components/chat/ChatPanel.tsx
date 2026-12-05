"use client";

/**
 * ChatPanel — the chat window UI (header, message log, quick replies, input).
 * It owns no logic: pass it the values returned by useChat().
 */
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { ChatMode, Msg } from "@/lib/chat/useChat";
import { platform } from "@/lib/platform";

const QUICK = ["What does Aura do?", "How do I connect my business?", "How do missed calls work?", "Book a demo"];

type Props = {
  messages: Msg[];
  busy: boolean;
  mode: ChatMode;
  /** Conversation status from the platform, e.g. "human_active". */
  status?: string;
  onSend: (text: string) => void;
  onReset?: () => void;
  onClose?: () => void;
  inputId: string;
  className?: string;
};

const MODE_LABEL: Record<ChatMode, string> = {
  unknown: "Aura assistant · online",
  ai: "Aura assistant · live",
  offline: "Offline demo · scripted replies",
};

export function ChatPanel({ messages, busy, mode, status, onSend, onReset, onClose, inputId, className = "" }: Props) {
  const [draft, setDraft] = useState("");
  const logRef = useRef<HTMLDivElement>(null);

  // Keep the newest text in view while it streams in.
  useEffect(() => {
    const el = logRef.current;
    console.log("platfrom", platform);
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.trim() || busy) return;
    onSend(draft);
    setDraft("");
  };

  const showQuick = messages.filter((m) => m.role === "user").length === 0;

  return (
    <div className={`chat ${className}`}>
      <header className="chat-head">
        <span className="chat-avatar" aria-hidden="true" />
        <div className="chat-title">
          <strong>{platform.demoBusinessName}</strong>
          <span className={`chat-status chat-status-${mode}`}>
            {status === "human_active" ? "Team member · live" : status === "handover" ? "Connecting you to the team…" : MODE_LABEL[mode]}
          </span>
        </div>
        {onReset && (
          <button type="button" className="chat-icon-btn" onClick={onReset} aria-label="Start a new conversation">
            New
          </button>
        )}
        {onClose && (
          <button type="button" className="chat-icon-btn" onClick={onClose} aria-label="Close chat">
            ✕
          </button>
        )}
      </header>

      <div className="chat-log" ref={logRef} aria-live="polite" aria-busy={busy}>
        {messages.map((m) =>
          m.role === "assistant" && !m.content ? (
            <p key={m.id} className="bubble bubble-bot typing" aria-label="Typing">
              <span /><span /><span />
            </p>
          ) : (
            m.author === "system" ? (
              <p key={m.id} className="chat-system">{m.content}</p>
            ) : (
            <div key={m.id} className="bubble-wrap">
              {m.author === "human" && <span className="bubble-tag">Team</span>}
              <p className={`bubble bubble-${m.role === "user" ? "user" : m.author === "human" ? "human" : "bot"}`}>{m.content}</p>
              {m.handover && (
                <p className="handover" role="status">
                  {mode === "ai"
                    ? "The team has been notified and will reply right here."
                    : "Handover requested (offline demo: no team is connected)."}
                </p>
              )}
            </div>
            )
          )
        )}
      </div>

      {showQuick && (
        <div className="chat-quick">
          {QUICK.map((q) => (
            <button key={q} type="button" onClick={() => onSend(q)} disabled={busy}>
              {q}
            </button>
          ))}
        </div>
      )}

      <form className="chat-form" onSubmit={submit}>
        <label htmlFor={inputId} className="sr-only">Your message</label>
        <input
          id={inputId}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Type a message…"
          autoComplete="off"
          maxLength={1000}
        />
        <button type="submit" className="btn" disabled={!draft.trim() || busy}>
          Send
        </button>
      </form>
    </div>
  );
}
