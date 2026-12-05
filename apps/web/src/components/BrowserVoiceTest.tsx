/**
 * Free voice test: talks to the agent using the browser's own speech
 * features (Web Speech API), so it costs nothing and needs no Vapi account.
 *
 *   you speak -> browser speech recognition (Chrome: Google, Edge: Microsoft)
 *   -> Aura web chat API in "voice" mode (spoken reply style)
 *   -> browser speech synthesis reads the reply -> listens again
 *
 * Works in Chrome and Edge (Edge has the most natural free voices); not in
 * Firefox. It tests what the agent says, not the real phone voice: use the
 * Vapi test for that.
 */
import { useEffect, useRef, useState } from "react";
import { Mic, PhoneOff } from "lucide-react";
import { api } from "../lib/api";
import { Button, Card, cx } from "./ui";

/* Minimal typings: the Web Speech API isn't in TypeScript's DOM lib. */
interface RecognitionResultEvent {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
}
interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: RecognitionResultEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
}
type RecognitionCtor = new () => Recognition;

const RecognitionImpl: RecognitionCtor | undefined =
  typeof window === "undefined"
    ? undefined
    : ((window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }).SpeechRecognition ??
      (window as unknown as { webkitSpeechRecognition?: RecognitionCtor }).webkitSpeechRecognition);
const supported = !!RecognitionImpl && typeof window !== "undefined" && "speechSynthesis" in window;

const VOICE_KEY = "aura.freeVoice.voice";
type State = "idle" | "starting" | "listening" | "thinking" | "speaking" | "ended";
interface Line {
  who: "you" | "agent" | "note";
  text: string;
}

/** English voices, most natural first (Edge "Online (Natural)" voices, then Google, then local). */
function englishVoices() {
  const score = (v: SpeechSynthesisVoice) =>
    (/natural/i.test(v.name) ? 4 : 0) + (/online|google/i.test(v.name) ? 2 : 0) + (v.lang === "en-AU" ? 1 : 0);
  return window.speechSynthesis
    .getVoices()
    .filter((v) => v.lang.toLowerCase().startsWith("en"))
    .sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name));
}

export function BrowserVoiceTest({ widgetKey }: { widgetKey?: string }) {
  const [state, setState] = useState<State>("idle");
  const [lines, setLines] = useState<Line[]>([]);
  const [heard, setHeard] = useState("");
  const [error, setError] = useState("");
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceName, setVoiceName] = useState(() => {
    try {
      return localStorage.getItem(VOICE_KEY) ?? "";
    } catch {
      return "";
    }
  });

  const active = useRef(false);
  const visitor = useRef<string | undefined>(undefined);
  const rec = useRef<Recognition | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!supported) return;
    const load = () => setVoices(englishVoices());
    load();
    window.speechSynthesis.addEventListener("voiceschanged", load);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", load);
  }, []);
  useEffect(() => () => stop(), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [lines.length, heard]);

  const add = (who: Line["who"], text: string) => setLines((l) => [...l, { who, text }]);

  const speak = (text: string) =>
    new Promise<void>((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      const v = voices.find((x) => x.name === voiceName) ?? voices[0];
      if (v) {
        u.voice = v;
        u.lang = v.lang;
      }
      u.rate = 1.02;
      u.onend = () => resolve();
      u.onerror = () => resolve();
      window.speechSynthesis.speak(u);
    });

  const listen = () => {
    if (!active.current || !RecognitionImpl) return;
    const r = new RecognitionImpl();
    rec.current = r;
    r.lang = "en-AU";
    r.interimResults = true;
    r.continuous = false;
    let final = "";
    r.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) final += res[0].transcript;
        else interim += res[0].transcript;
      }
      setHeard(final || interim);
    };
    r.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        setError("Microphone blocked. Allow it in the browser's address bar, then try again.");
        stop();
      } else if (e.error === "network") {
        setError("Speech recognition needs an internet connection.");
        stop();
      }
      // "no-speech" and "aborted" fall through to onend, which listens again.
    };
    r.onend = () => {
      setHeard("");
      if (!active.current) return;
      const text = final.trim();
      if (text) void turn(text);
      else listen(); // silence: keep listening
    };
    setState("listening");
    r.start();
  };

  const turn = async (text: string) => {
    add("you", text);
    setState("thinking");
    try {
      const r = await api<{ reply: { body: string } | null }>(`/public/webchat/${widgetKey}/messages`, {
        method: "POST",
        json: { visitorId: visitor.current, text, mode: "voice" },
      });
      if (!active.current) return;
      if (!r.reply) {
        add("note", "The AI handed over to your team (see the Inbox). Call ended.");
        return stop();
      }
      add("agent", r.reply.body);
      setState("speaking");
      await speak(r.reply.body);
      listen();
    } catch (err) {
      setError((err as Error).message);
      stop();
    }
  };

  const start = async () => {
    if (!widgetKey) return;
    setError("");
    setLines([]);
    setState("starting");
    active.current = true;
    try {
      const s = await api<{ visitorId: string; greeting: string }>(`/public/webchat/${widgetKey}/sessions`, { method: "POST", json: {} });
      visitor.current = s.visitorId;
      add("agent", s.greeting);
      setState("speaking");
      await speak(s.greeting);
      listen();
    } catch (err) {
      setError((err as Error).message);
      stop();
    }
  };

  function stop() {
    active.current = false;
    rec.current?.abort();
    rec.current = null;
    if (supported) window.speechSynthesis.cancel();
    setHeard("");
    setState((s) => (s === "idle" ? "idle" : "ended"));
  }

  const live = state !== "idle" && state !== "ended";
  const status: Record<State, string> = {
    idle: "Talk to your agent using your browser's built-in voice. Free: no Vapi minutes.",
    starting: "Starting… allow the microphone when your browser asks.",
    listening: "Listening… speak, then pause.",
    thinking: "Thinking…",
    speaking: "Your agent is speaking…",
    ended: "Call ended. The conversation is in the Inbox.",
  };

  return (
    <Card className="mb-4 p-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-bold">
            Free voice <span className="ml-1 rounded-full bg-paper px-2 py-0.5 text-xs font-semibold text-muted">browser</span>
          </h2>
          <p className="text-sm text-muted">
            {supported ? status[state] : "Not supported in this browser. Use Microsoft Edge or Google Chrome."}
          </p>
        </div>
        {supported && (live ? (
          <Button variant="secondary" onClick={stop}><PhoneOff size={16} /> End</Button>
        ) : (
          <Button variant="secondary" disabled={!widgetKey} onClick={start}><Mic size={16} /> {state === "ended" ? "Talk again" : "Start free voice"}</Button>
        ))}
      </div>

      {supported && voices.length > 0 && (
        <label className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted">Voice</span>
          <select
            className="min-w-0 max-w-full rounded-lg border border-line bg-white px-2 py-1.5"
            value={voiceName || voices[0]?.name}
            onChange={(e) => {
              setVoiceName(e.target.value);
              try {
                localStorage.setItem(VOICE_KEY, e.target.value);
              } catch {
                /* storage blocked: choice lasts for this visit */
              }
            }}
          >
            {voices.map((v) => (
              <option key={v.name} value={v.name}>{v.name} ({v.lang})</option>
            ))}
          </select>
        </label>
      )}

      {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
      {(lines.length > 0 || heard) && (
        <div className="mt-4 grid max-h-64 gap-2 overflow-y-auto rounded-xl bg-paper p-3 text-sm">
          {lines.map((l, i) =>
            l.who === "note" ? (
              <p key={i} className="text-center text-xs text-muted">{l.text}</p>
            ) : (
              <p key={i}><b>{l.who === "you" ? "You" : "Agent"}:</b> {l.text}</p>
            ),
          )}
          {heard && <p className={cx("text-muted")}><b>You:</b> {heard}…</p>}
          <div ref={bottom} />
        </div>
      )}
      <p className="mt-3 text-xs text-muted">
        Tests what your agent says, using the same knowledge and tools as real calls. The robotic voice is your browser's, not the phone voice:
        for that, use the Vapi call above. Best in Microsoft Edge.
      </p>
    </Card>
  );
}
