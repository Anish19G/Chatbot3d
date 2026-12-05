/**
 * "Get started": the owner's setup checklist. Each step ticks itself off from
 * real data (knowledge added, agent edited, a test chat, a phone number, the
 * first inbound call). Only "website chat added" can't be detected, so the
 * owner marks it done (stored per organization in this browser).
 */
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { api, type Agent, type Call, type Channel, type ConversationListItem, type KnowledgeDoc, type Me } from "../lib/api";
import { Button, Card, CopyRow, PageHeader, cx } from "../components/ui";

type StepId = "knowledge" | "agent" | "test" | "number" | "forward" | "webchat";

const flagKey = (orgId: string) => `aura.setup.webchat.${orgId}`;
const readFlag = (orgId?: string) => {
  if (!orgId) return false;
  try {
    return localStorage.getItem(flagKey(orgId)) === "1";
  } catch {
    return false;
  }
};

/** Setup progress, shared by this page and the Overview banner. */
export function useSetupProgress() {
  const me = useQuery({ queryKey: ["me"], queryFn: () => api<Me>("/api/auth/me") });
  const knowledge = useQuery({ queryKey: ["knowledge"], queryFn: () => api<KnowledgeDoc[]>("/api/knowledge") });
  const agents = useQuery({ queryKey: ["agents"], queryFn: () => api<Agent[]>("/api/agents") });
  const channels = useQuery({ queryKey: ["channels"], queryFn: () => api<Channel[]>("/api/channels") });
  const calls = useQuery({ queryKey: ["calls"], queryFn: () => api<Call[]>("/api/calls") });
  const chats = useQuery({
    queryKey: ["conversations", "webchat"],
    queryFn: () => api<ConversationListItem[]>("/api/conversations?channel=webchat"),
  });
  const orgId = me.data?.organization.id;
  const [webchatFlag, setWebchatFlag] = useState<boolean | null>(null);
  const webchatDone = webchatFlag ?? readFlag(orgId);

  const orgName = me.data?.organization.name ?? "";
  const agent = agents.data?.[0];
  const defaultGreeting = `Hi, thanks for contacting ${orgName}! This is Ava. How can I help you today?`;
  const phone = channels.data?.find((c) => c.type === "phone" && c.enabled);
  const webchat = channels.data?.find((c) => c.type === "webchat");

  const done: Record<StepId, boolean> = {
    knowledge: (knowledge.data?.length ?? 0) > 0,
    agent: !!agent && (agent.name !== "Ava" || agent.greeting !== defaultGreeting || !!agent.transferPhone),
    test: (chats.data?.length ?? 0) > 0,
    number: !!phone,
    forward: !!calls.data?.some((c) => c.direction === "inbound"),
    webchat: webchatDone,
  };
  const loaded = [me, knowledge, agents, channels, calls, chats].every((q) => q.isSuccess);
  const count = Object.values(done).filter(Boolean).length;

  const setWebchat = (v: boolean) => {
    setWebchatFlag(v);
    try {
      if (orgId) v ? localStorage.setItem(flagKey(orgId), "1") : localStorage.removeItem(flagKey(orgId));
    } catch {
      /* storage blocked: the tick lasts for this visit */
    }
  };

  return { loaded, done, count, total: 6, phone, webchat, setWebchat };
}

/** +61480001111 -> 0480 001 111 (Australian mobiles); other numbers unchanged. */
function localFormat(e164: string) {
  const m = e164.replace(/\s+/g, "").match(/^\+61(4\d{2})(\d{3})(\d{3})$/);
  return m ? `0${m[1]} ${m[2]} ${m[3]}` : e164;
}

export function GetStartedPage() {
  const p = useSetupProgress();
  const firstOpen = (["knowledge", "agent", "test", "number", "forward", "webchat"] as StepId[]).find((s) => !p.done[s]);
  const allDone = p.count === p.total;

  return (
    <div className="mx-auto max-w-[900px] p-6 lg:p-10">
      <PageHeader
        title="Get started"
        subtitle="Six steps to have Aura answer the calls and chats you miss. Each one ticks itself off when it's done."
      />

      <Card className="mb-6 p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="font-bold">{allDone ? "All set. Aura is answering for you." : `${p.count} of ${p.total} done`}</p>
          {allDone && <Link to="/inbox" className="text-sm font-semibold text-coral-deep hover:underline">Open inbox</Link>}
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-paper" role="progressbar" aria-valuemin={0} aria-valuemax={p.total} aria-valuenow={p.count}>
          <div className="h-full rounded-full bg-coral transition-all" style={{ width: `${(p.count / p.total) * 100}%` }} />
        </div>
      </Card>

      <ol className="grid gap-3">
        <Step n={1} title="Add your business information" done={p.done.knowledge} open={firstOpen === "knowledge"}
          summary="Opening hours, services, prices and common questions. Your assistant answers only from this.">
          <p>Add one document per topic, for example “Opening hours”, “Prices”, “Parking and location”. Leave a blank line between facts.</p>
          <Go to="/knowledge">Open Knowledge</Go>
        </Step>

        <Step n={2} title="Choose the name, voice and greeting" done={p.done.agent} open={firstOpen === "agent"}
          summary="What callers hear first, and where to send them when they ask for a person.">
          <p>Set the <b>Agent name</b>, pick a <b>voice</b>, write a short <b>greeting</b>, and add your staff number under <b>Transfer calls to</b>.</p>
          <Go to="/agent">Open AI agent</Go>
        </Step>

        <Step n={3} title="Try your assistant" done={p.done.test} open={firstOpen === "test"}
          summary="Ask a few questions your customers often ask.">
          <p>Type questions like “Are you open Saturday?” or “Can I book for Tuesday?”. If an answer is wrong, fix it in Knowledge.</p>
          <Go to="/playground">Open Test your AI</Go>
        </Step>

        <Step n={4} title="Your Aura phone number" done={p.done.number} open={firstOpen === "number"}
          summary={p.phone ? `Your number: ${localFormat(p.phone.address)}` : "Your Aura team connects a number for you."}>
          {p.phone ? (
            <p>Missed calls forwarded to <b className="tabular-nums">{localFormat(p.phone.address)}</b> are answered by your assistant.</p>
          ) : (
            <p>Nothing to do here. Your Aura team is setting up your number, and it appears here when it's ready, usually within a few days.</p>
          )}
        </Step>

        <Step n={5} title="Forward missed calls to Aura" done={p.done.forward} open={firstOpen === "forward"}
          summary={p.done.forward ? "Your first call has come through." : "Done on your own phone. Ticks off after the first forwarded call."}>
          {p.phone ? <Forwarding number={p.phone.address} /> : <p className="text-muted">Available once your Aura number is ready (step 4).</p>}
        </Step>

        <Step n={6} title="Add the chat bubble to your website" done={p.done.webchat} open={firstOpen === "webchat"}
          summary="One line of code, or send this step to whoever looks after your website.">
          {p.webchat?.setup.embedSnippet && (
            <>
              <p>Paste this just above <code>&lt;/body&gt;</code> on every page of your website:</p>
              <CopyRow value={p.webchat.setup.embedSnippet} />
            </>
          )}
          <ul className="grid gap-1 text-sm text-muted sm:grid-cols-2">
            <li><b className="text-ink">WordPress:</b> “WPCode” plugin → Header &amp; Footer → Footer</li>
            <li><b className="text-ink">Wix:</b> Settings → Custom code → Body end</li>
            <li><b className="text-ink">Shopify:</b> Themes → Edit code → theme.liquid</li>
            <li><b className="text-ink">Squarespace:</b> Settings → Advanced → Code injection → Footer</li>
          </ul>
          <div>
            <Button variant={p.done.webchat ? "secondary" : "primary"} onClick={() => p.setWebchat(!p.done.webchat)}>
              {p.done.webchat ? "Mark as not done" : "I've added it"}
            </Button>
          </div>
        </Step>
      </ol>
    </div>
  );
}

function Step({ n, title, summary, done, open, children }: { n: number; title: string; summary: string; done: boolean; open: boolean; children: ReactNode }) {
  const [expanded, setExpanded] = useState<boolean | null>(null);
  const show = expanded ?? open;
  return (
    <li>
      <Card className={cx(open && "border-coral/60 shadow-[0_0_0_3px_rgba(255,106,61,.12)]")}>
        <button className="flex w-full items-start gap-4 p-5 text-left" onClick={() => setExpanded(!show)} aria-expanded={show}>
          <span
            className={cx(
              "grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm font-extrabold",
              done ? "bg-emerald-500 text-white" : open ? "bg-coral text-ink" : "bg-paper text-muted",
            )}
            aria-label={done ? "Done" : `Step ${n}`}
          >
            {done ? <Check size={18} strokeWidth={3} /> : n}
          </span>
          <span className="min-w-0 flex-1">
            <span className={cx("block font-bold", done && "text-muted")}>{title}</span>
            <span className="block text-sm text-muted">{summary}</span>
          </span>
          <span className="shrink-0 text-sm font-semibold text-muted">{show ? "Hide" : done ? "Review" : "Show"}</span>
        </button>
        {show && <div className="grid gap-3 border-t border-line px-5 py-4 text-[15px] sm:pl-[4.25rem]">{children}</div>}
      </Card>
    </li>
  );
}

function Go({ to, children }: { to: string; children: ReactNode }) {
  return (
    <div>
      <Link to={to} className="inline-flex min-h-10 items-center rounded-lg bg-coral px-4 text-sm font-semibold text-ink hover:bg-[#ff8358]">
        {children}
      </Link>
    </div>
  );
}

const PHONES = [
  { id: "mobile", label: "Mobile" },
  { id: "landline", label: "Landline" },
  { id: "office", label: "Office phone system" },
] as const;

function Forwarding({ number }: { number: string }) {
  const [tab, setTab] = useState<(typeof PHONES)[number]["id"]>("mobile");
  const raw = number.replace(/\s+/g, "");
  const local = localFormat(raw);
  return (
    <>
      <p>This is set on <b>your business phone</b>, not in Aura. Your phone still rings first; only calls you miss come to your assistant.</p>
      <div className="flex flex-wrap gap-2" role="tablist">
        {PHONES.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cx(
              "min-h-10 rounded-full border px-4 text-sm font-semibold",
              tab === t.id ? "border-ink bg-ink text-white" : "border-line bg-white hover:border-ink/30",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "mobile" && (
        <div className="grid gap-3">
          <p className="text-sm text-muted">Type each code in your phone's keypad and press call. Do all three.</p>
          <CopyRow label="When you don't answer within 20 seconds" value={`**61*${raw}*20#`} />
          <CopyRow label="When you're busy on another call" value={`**67*${raw}#`} />
          <CopyRow label="When your phone is off or has no signal" value={`**62*${raw}#`} />
          <p className="text-sm text-muted">
            To pause Aura, dial <code>##002#</code>. On Android you can also use Phone → Settings → Calls → Call forwarding. On iPhone use the codes:
            the iPhone setting forwards every call.
          </p>
        </div>
      )}
      {tab === "landline" && (
        <p>
          Log in to your phone company's online account and look for <b>Call diversion</b>, or call them and say: <i>“Please divert calls on no
          answer, busy and unreachable to <span className="tabular-nums">{local}</span>.”</i>
        </p>
      )}
      {tab === "office" && (
        <>
          <p>Ask whoever manages your office phones (3CX, RingCentral, Teams Phone and similar) to add this rule:</p>
          <CopyRow value={`No answer after 20 seconds or all lines busy: forward to ${raw}`} />
          <p className="text-sm text-muted">Optional: forward all calls outside business hours too, so Aura covers the night.</p>
        </>
      )}
      <p className="text-sm text-muted">
        To test: call your business number from another phone and don't answer. After about 20 seconds your assistant answers, and this step
        ticks off.
      </p>
    </>
  );
}
