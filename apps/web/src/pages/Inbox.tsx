/**
 * Unified inbox: every conversation from every channel in one list.
 * Left: conversation list with filters. Middle: the thread and reply box.
 * Right: customer details, AI summary and the take-over / hand-back controls.
 */
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Bot, CheckCircle2, Headphones, Phone, Send } from "lucide-react";
import { api, type ChannelType, type ConversationDetail, type ConversationListItem } from "../lib/api";
import {
  Button,
  CHANNEL_META,
  ChannelIcon,
  Empty,
  ErrorText,
  StatusBadge,
  Textarea,
  contactName,
  cx,
  timeAgo,
} from "../components/ui";

const FILTERS = [
  { id: "open", label: "Open" },
  { id: "handover", label: "Needs a human" },
  { id: "human_active", label: "With team" },
  { id: "closed", label: "Closed" },
] as const;

export function InboxPage() {
  const { id } = useParams();
  const [status, setStatus] = useState<string>("open");
  const [channel, setChannel] = useState<ChannelType | "">("");

  const list = useQuery({
    queryKey: ["conversations", status, channel],
    queryFn: () =>
      api<ConversationListItem[]>(`/api/conversations?status=${status}${channel ? `&channel=${channel}` : ""}`),
  });

  return (
    <div className="grid h-full grid-cols-[minmax(0,1fr)] lg:grid-cols-[340px_minmax(0,1fr)]">
      <aside className={cx("flex min-h-0 flex-col border-r border-line bg-white", id && "hidden lg:flex")}>
        <div className="border-b border-line p-4">
          <h1 className="text-xl font-extrabold">Inbox</h1>
          <div className="mt-3 flex flex-wrap gap-1.5" role="tablist" aria-label="Status filter">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                role="tab"
                aria-selected={status === f.id}
                onClick={() => setStatus(f.id)}
                className={cx(
                  "min-h-8 rounded-full px-3 text-sm font-medium",
                  status === f.id ? "bg-ink text-white" : "bg-paper text-muted hover:text-ink",
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
          <select
            aria-label="Channel filter"
            value={channel}
            onChange={(e) => setChannel(e.target.value as ChannelType | "")}
            className="mt-3 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm"
          >
            <option value="">All channels</option>
            {(Object.keys(CHANNEL_META) as ChannelType[]).map((c) => (
              <option key={c} value={c}>
                {CHANNEL_META[c].label}
              </option>
            ))}
          </select>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {list.data?.map((c) => (
            <li key={c.id}>
              <Link
                to={`/inbox/${c.id}`}
                className={cx(
                  "flex gap-3 border-b border-line px-4 py-3.5 hover:bg-paper",
                  c.id === id && "bg-coral-soft hover:bg-coral-soft",
                )}
              >
                <span className="mt-0.5">
                  <ChannelIcon type={c.channel.type} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <p className="flex-1 truncate font-semibold">{contactName(c.contact)}</p>
                    <span className="shrink-0 text-xs text-muted">{timeAgo(c.lastMessageAt)}</span>
                  </div>
                  <p className="mt-0.5 truncate text-sm text-muted">{c.lastMessage}</p>
                  {c.status !== "ai_active" && (
                    <div className="mt-1.5">
                      <StatusBadge status={c.status} />
                    </div>
                  )}
                </div>
              </Link>
            </li>
          ))}
          {list.data?.length === 0 && <Empty title="Nothing here" body="Conversations matching this filter will appear here." />}
        </ul>
      </aside>

      <section className={cx("min-h-0", !id && "hidden lg:block")}>
        {id ? <Thread id={id} /> : <Empty title="Select a conversation" body="Pick one from the list to read it and reply." />}
      </section>
    </div>
  );
}

function Thread({ id }: { id: string }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const bottom = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState("");
  const { data: c, error } = useQuery({
    queryKey: ["conversation", id],
    queryFn: () => api<ConversationDetail>(`/api/conversations/${id}`),
  });

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [c?.messages.length]);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["conversation", id] });
    qc.invalidateQueries({ queryKey: ["conversations"] });
  };
  const reply = useMutation({
    mutationFn: (body: string) => api(`/api/conversations/${id}/messages`, { method: "POST", json: { body } }),
    onSuccess: () => {
      setDraft("");
      refresh();
    },
  });
  const setStatus = useMutation({
    mutationFn: (status: string) => api(`/api/conversations/${id}/status`, { method: "POST", json: { status } }),
    onSuccess: refresh,
  });

  if (error) return <div className="p-6"><ErrorText error={error} /></div>;
  if (!c) return null;

  const isPhone = c.channel.type === "phone";
  const call = c.calls[0];
  const send = (e: FormEvent) => {
    e.preventDefault();
    if (draft.trim()) reply.mutate(draft.trim());
  };

  return (
    <div className="grid h-full grid-cols-[minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_300px]">
      <div className="flex min-h-0 flex-col">
        <header className="flex items-center gap-3 border-b border-line bg-white px-4 py-3">
          <button className="rounded-lg p-2 hover:bg-ink/5 lg:hidden" onClick={() => navigate("/inbox")} aria-label="Back to list">
            <ArrowLeft size={18} />
          </button>
          <ChannelIcon type={c.channel.type} size={18} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-bold">{contactName(c.contact)}</p>
            <p className="text-xs text-muted">
              {CHANNEL_META[c.channel.type].label} · {c.channel.name}
            </p>
          </div>
          <StatusBadge status={c.status} />
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto bg-paper px-4 py-5">
          <div className="mx-auto grid max-w-2xl gap-3">
            {c.messages.map((m) =>
              m.author === "system" ? (
                <p key={m.id} className="text-center text-xs text-muted">{m.body}</p>
              ) : (
                <div key={m.id} className={cx("flex", m.direction === "inbound" ? "justify-start" : "justify-end")}>
                  <div className="max-w-[80%]">
                    <div
                      className={cx(
                        "whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-[15px] leading-relaxed",
                        m.author === "contact" && "rounded-bl-md bg-white",
                        m.author === "ai" && "rounded-br-md bg-ink text-white",
                        m.author === "human" && "rounded-br-md bg-signal text-white",
                      )}
                    >
                      {m.body}
                    </div>
                    <p className={cx("mt-1 flex items-center gap-1 text-[11px] text-muted", m.direction === "outbound" && "justify-end")}>
                      {m.author === "ai" && <><Bot size={12} /> AI · </>}
                      {m.author === "human" && <><Headphones size={12} /> Team · </>}
                      {new Date(m.createdAt).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" })}
                      {m.direction === "outbound" && !isPhone && ` · ${m.status}`}
                    </p>
                  </div>
                </div>
              ),
            )}
            <div ref={bottom} />
          </div>
        </div>

        {isPhone ? (
          <p className="border-t border-line bg-white px-4 py-3 text-sm text-muted">
            This was a phone call. Reply by calling back from the Calls page.
          </p>
        ) : c.status === "closed" ? (
          <div className="flex items-center justify-between border-t border-line bg-white px-4 py-3 text-sm text-muted">
            Conversation closed.
            <Button variant="secondary" onClick={() => setStatus.mutate("ai_active")}>Reopen with AI</Button>
          </div>
        ) : (
          <form onSubmit={send} className="border-t border-line bg-white p-3">
            {c.status === "ai_active" && (
              <p className="mb-2 text-xs text-muted">The AI is handling this. Sending a message takes over the conversation.</p>
            )}
            <div className="flex items-end gap-2">
              <Textarea
                aria-label="Reply"
                rows={2}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) send(e);
                }}
                placeholder={`Reply by ${CHANNEL_META[c.channel.type].label}…`}
                className="resize-none"
              />
              <Button type="submit" disabled={!draft.trim() || reply.isPending} aria-label="Send">
                <Send size={16} />
              </Button>
            </div>
            <ErrorText error={reply.error} />
          </form>
        )}
      </div>

      <aside className="hidden min-h-0 overflow-y-auto border-l border-line bg-white p-5 xl:block">
        <h2 className="text-sm font-bold uppercase text-muted">Customer</h2>
        <dl className="mt-3 grid gap-2 text-sm">
          <div><dt className="text-muted">Name</dt><dd className="font-medium">{c.contact.name ?? "Unknown"}</dd></div>
          {c.contact.phone && <div><dt className="text-muted">Phone</dt><dd className="font-medium tabular-nums">{c.contact.phone}</dd></div>}
          {c.contact.email && <div><dt className="text-muted">Email</dt><dd className="font-medium">{c.contact.email}</dd></div>}
        </dl>

        {(c.handoverReason || c.summary) && (
          <div className="mt-6 grid gap-3">
            {c.handoverReason && (
              <div className="rounded-xl bg-amber-50 p-3 text-sm">
                <p className="font-semibold text-amber-900">Why the AI handed over</p>
                <p className="mt-1 text-amber-900/80">{c.handoverReason}</p>
              </div>
            )}
            {c.summary && (
              <div className="rounded-xl bg-paper p-3 text-sm">
                <p className="font-semibold">AI summary</p>
                <p className="mt-1 text-muted">{c.summary}</p>
              </div>
            )}
          </div>
        )}

        {call && (
          <div className="mt-6 rounded-xl border border-line p-3 text-sm">
            <p className="flex items-center gap-2 font-semibold"><Phone size={14} /> {call.direction === "inbound" ? "Inbound" : "Outbound"} call</p>
            <p className="mt-1 text-muted">
              {call.durationSeconds ? `${Math.floor(call.durationSeconds / 60)}m ${call.durationSeconds % 60}s` : call.status}
              {call.endedReason && ` · ${call.endedReason.replaceAll("-", " ")}`}
            </p>
            {call.recordingUrl && (
              <audio controls src={call.recordingUrl} className="mt-2 w-full" aria-label="Call recording" />
            )}
          </div>
        )}

        {!isPhone && c.status !== "closed" && (
          <div className="mt-6 grid gap-2">
            {c.status !== "human_active" && (
              <Button onClick={() => setStatus.mutate("human_active")}><Headphones size={16} /> Take over</Button>
            )}
            {c.status !== "ai_active" && (
              <Button variant="secondary" onClick={() => setStatus.mutate("ai_active")}><Bot size={16} /> Hand back to AI</Button>
            )}
            <Button variant="ghost" onClick={() => setStatus.mutate("closed")}><CheckCircle2 size={16} /> Close conversation</Button>
          </div>
        )}
      </aside>
    </div>
  );
}
