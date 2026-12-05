/**
 * "Test your AI": chats with the agent through the real public web chat API,
 * exactly as a website visitor would. Test conversations show in the inbox.
 */
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { RotateCcw, Send } from "lucide-react";
import { api, type Channel } from "../lib/api";
import { Button, Card, Empty, Input, PageHeader, cx } from "../components/ui";

interface Line {
  author: "contact" | "ai" | "human" | "system";
  body: string;
}

export function PlaygroundPage() {
  const { data: channels } = useQuery({ queryKey: ["channels"], queryFn: () => api<Channel[]>("/api/channels") });
  const widget = channels?.find((c) => c.type === "webchat" && c.enabled);
  const [visitorId, setVisitorId] = useState<string>();
  const [lines, setLines] = useState<Line[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);

  const start = async () => {
    if (!widget) return;
    const s = await api<{ visitorId: string; greeting: string }>(`/public/webchat/${widget.address}/sessions`, { method: "POST", json: {} });
    setVisitorId(s.visitorId);
    setLines([{ author: "ai", body: s.greeting }]);
  };
  useEffect(() => {
    start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [widget?.address]);
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [lines.length]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || !widget || !visitorId) return;
    setDraft("");
    setLines((l) => [...l, { author: "contact", body: text }]);
    setBusy(true);
    try {
      const r = await api<{ reply: { body: string } | null; conversationStatus: string }>(
        `/public/webchat/${widget.address}/messages`,
        { method: "POST", json: { visitorId, text } },
      );
      setLines((l) => [
        ...l,
        r.reply ? { author: "ai", body: r.reply.body } : { author: "system", body: "The AI is waiting for your team to reply (see the Inbox)." },
      ]);
    } catch (err) {
      setLines((l) => [...l, { author: "system", body: (err as Error).message }]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-[760px] p-6 lg:p-10">
      <PageHeader
        title="Test your AI"
        subtitle="Chat with your agent as a customer would. Try prices, a booking, or asking for a person."
        actions={<Button variant="secondary" onClick={() => { setVisitorId(undefined); start(); }}><RotateCcw size={16} /> New chat</Button>}
      />
      {!widget ? (
        <Card><Empty title="Add a web chat channel first" body="The playground uses your website chat channel." /></Card>
      ) : (
        <Card className="flex h-[min(620px,70vh)] flex-col overflow-hidden">
          <div className="min-h-0 flex-1 overflow-y-auto bg-paper p-5">
            <div className="grid gap-3">
              {lines.map((l, i) =>
                l.author === "system" ? (
                  <p key={i} className="text-center text-xs text-muted">{l.body}</p>
                ) : (
                  <div key={i} className={cx("flex", l.author === "contact" ? "justify-end" : "justify-start")}>
                    <p
                      className={cx(
                        "max-w-[80%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-[15px] leading-relaxed",
                        l.author === "contact" ? "rounded-br-md bg-signal text-white" : "rounded-bl-md bg-white",
                      )}
                    >
                      {l.body}
                    </p>
                  </div>
                ),
              )}
              {busy && <p className="text-sm text-muted">Typing…</p>}
              <div ref={bottom} />
            </div>
          </div>
          <form onSubmit={send} className="flex gap-2 border-t border-line bg-white p-3">
            <Input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Type as a customer…" aria-label="Message" maxLength={1000} />
            <Button type="submit" disabled={busy || !draft.trim()} aria-label="Send"><Send size={16} /></Button>
          </form>
        </Card>
      )}
    </div>
  );
}
