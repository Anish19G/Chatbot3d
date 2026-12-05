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
            This chat is Aura itself, running on {platform.demoBusinessName}&apos;s own
            website. Ask what Aura does, how to connect your business or how
            missed calls work, or ask for a person: the conversation appears in
            the dashboard inbox, where the team can reply to you here.
          </p>
          <p className="note">
            Answers come from Aura&apos;s AI agent and Aura&apos;s own knowledge base,
            the same way it works for your business. If the platform can&apos;t be
            reached, scripted replies are used instead.
          </p>
        </div>
      </div>
    </section>
  );
}
