/**
 * "Test your AI": chats with the agent through the real public web chat API,
 * exactly as a website visitor would. Test conversations show in the inbox.
 */
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Mic, PhoneOff, RotateCcw, Send } from "lucide-react";
import { api, type Channel } from "../lib/api";
import { BrowserVoiceTest } from "../components/BrowserVoiceTest";
import { Button, Card, Empty, Input, PageHeader, cx } from "../components/ui";

interface Line {
  author: "contact" | "ai" | "human" | "system";
  body: string;
}

/** Vapi Web SDK, loaded only when a voice test starts. Pinned version. */
const VAPI_SDK = "https://cdn.jsdelivr.net/npm/@vapi-ai/web@3.1.1/+esm";

interface VapiClient {
  start(assistant: unknown): Promise<{ id?: string } | null>;
  stop(): void;
  on(event: string, cb: (arg?: any) => void): void; // eslint-disable-line @typescript-eslint/no-explicit-any
}

type VoiceState = "idle" | "connecting" | "live" | "ended";

/** "Talk by voice": a real Vapi call in the browser, no phone number needed. */
function VoiceTest() {
  const [state, setState] = useState<VoiceState>("idle");
  const [speaking, setSpeaking] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [error, setError] = useState("");
  const vapi = useRef<VapiClient | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => () => vapi.current?.stop(), []);
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [lines.length]);

  const start = async () => {
    setError("");
    setLines([]);
    setState("connecting");
    try {
      const t = await api<{ callId: string; publicKey: string; assistantId: string }>("/api/calls/web-test", { method: "POST" });
      const mod = await import(/* @vite-ignore */ VAPI_SDK);
      const Vapi = (mod.default?.default ?? mod.default) as new (key: string) => VapiClient;
      const client = new Vapi(t.publicKey);
      vapi.current = client;
      client.on("call-start", () => setState("live"));
      client.on("call-end", () => {
        setState("ended");
        setSpeaking(false);
      });
      client.on("speech-start", () => setSpeaking(true));
      client.on("speech-end", () => setSpeaking(false));
      client.on("message", (m) => {
        if (m?.type === "transcript" && m.transcriptType === "final") {
          setLines((l) => [...l, { author: m.role === "user" ? "contact" : "ai", body: m.transcript }]);
        }
      });
      client.on("error", (e) => {
        setError(String(e?.error?.message ?? e?.errorMsg ?? e?.message ?? "The voice call failed."));
        setState("ended");
      });
      const call = await client.start(t.assistantId);
      if (call?.id) {
        await api(`/api/calls/web-test/${t.callId}/attach`, { method: "POST", json: { vapiCallId: call.id } }).catch(() => undefined);
      }
    } catch (err) {
      setError((err as Error).message);
      setState("ended");
    }
  };

  const live = state === "live" || state === "connecting";
  return (
    <Card className="mb-4 p-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-bold">
            Vapi voice <span className="ml-1 rounded-full bg-paper px-2 py-0.5 text-xs font-semibold text-muted">real phone voice</span>
          </h2>
          <p className="text-sm text-muted">
            {state === "connecting"
              ? "Connecting… allow the microphone when your browser asks."
              : state === "live"
                ? speaking ? "Your agent is speaking…" : "Listening. Speak like a caller would."
                : "A real phone-style call in your browser. Uses Vapi minutes; no phone number needed."}
          </p>
        </div>
        {live ? (
          <Button variant="secondary" onClick={() => vapi.current?.stop()}><PhoneOff size={16} /> End call</Button>
        ) : (
          <Button onClick={start}><Mic size={16} /> {state === "ended" ? "Call again" : "Start voice call"}</Button>
        )}
      </div>
      {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
      {lines.length > 0 && (
        <div className="mt-4 grid max-h-64 gap-2 overflow-y-auto rounded-xl bg-paper p-3 text-sm">
          {lines.map((l, i) => (
            <p key={i}><b>{l.author === "contact" ? "You" : "Agent"}:</b> {l.body}</p>
          ))}
          <div ref={bottom} />
        </div>
      )}
      {state === "ended" && !error && (
        <p className="mt-3 text-xs text-muted">The recording, transcript and summary appear under Calls in a minute or so.</p>
      )}
    </Card>
  );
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
      <VoiceTest />
      <BrowserVoiceTest widgetKey={widget?.address} />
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
