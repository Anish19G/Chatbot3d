"use client";

/**
 * ChatWidget — the floating chat button in the bottom-right corner,
 * available on every part of the page. Opens a ChatPanel in a pop-up
 * (a full-screen sheet on phones). Press Escape to close.
 */
import { useEffect, useRef, useState } from "react";
import { useChat } from "@/lib/chat/useChat";
import { ChatPanel } from "./ChatPanel";

export function ChatWidget() {
  const [open, setOpen] = useState(false);
  const chat = useChat("widget");
  const launcherRef = useRef<HTMLButtonElement>(null);

  // Escape closes; focus moves into the input on open and back on close.
  useEffect(() => {
    if (!open) return;
    document.getElementById("widget-input")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const close = () => {
    setOpen(false);
    launcherRef.current?.focus();
  };

  return (
    <div className="widget">
      {open && (
        <div className="widget-panel" role="dialog" aria-label="Chat with the AI receptionist">
          <ChatPanel
            messages={chat.messages}
            busy={chat.busy}
            mode={chat.mode}
            status={chat.status}
            onSend={chat.send}
            onReset={chat.reset}
            onClose={close}
            inputId="widget-input"
          />
        </div>
      )}

      <button
        ref={launcherRef}
        type="button"
        className={`widget-launcher ${open ? "is-open" : ""}`}
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <span className="widget-orb" aria-hidden="true" />
        {open ? "Close chat" : "Ask us anything"}
      </button>
    </div>
  );
}
