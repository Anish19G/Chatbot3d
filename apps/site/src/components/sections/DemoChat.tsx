"use client";

/**
 * DemoChat — the "Talk to it yourself" section. Uses the same AI chat
 * (useChat + ChatPanel) as the floating widget, embedded in the page.
 */
import { useChat } from "@/lib/chat/useChat";
import { platform } from "@/lib/platform";
import { ChatPanel } from "@/components/chat/ChatPanel";

export function DemoChat() {
  const chat = useChat("demo");

  return (
    <section id="demo" className="band section demo">
      <div className="demo-inner">
        <ChatPanel
          className="reveal"
          messages={chat.messages}
          busy={chat.busy}
          mode={chat.mode}
          status={chat.status}
          onSend={chat.send}
          onReset={chat.reset}
          inputId="demo-input"
        />

        <div className="section-head demo-copy reveal">
          <h2>Talk to it yourself</h2>
          <p>
            This is a live Aura web chat channel for {platform.demoBusinessName},
            a sample dental clinic. Ask about hours, prices or parking, book a
            check-up, or ask for a person: the conversation appears in the
            dashboard inbox, where a team member can reply to you here.
          </p>
          <p className="note">
            Sample business. Answers come from the Aura platform&apos;s AI agent and
            the clinic&apos;s knowledge base. If the platform can&apos;t be reached,
            scripted replies are used instead.
          </p>
        </div>
      </div>
    </section>
  );
}
