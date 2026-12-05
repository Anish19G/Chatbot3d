import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { api, type ConversationListItem, type Overview } from "../lib/api";
import { CHANNEL_META, Card, ChannelIcon, PageHeader, StatusBadge, contactName, timeAgo } from "../components/ui";
import { useSetupProgress } from "./GetStarted";

export function OverviewPage() {
  const setup = useSetupProgress();
  const { data } = useQuery({ queryKey: ["overview"], queryFn: () => api<Overview>("/api/analytics/overview?days=30") });
  const waiting = useQuery({
    queryKey: ["conversations", "handover"],
    queryFn: () => api<ConversationListItem[]>("/api/conversations?status=handover"),
  });

  const max = Math.max(1, ...(data?.conversations.daily.map((d) => d.count) ?? [1]));
  const totalByChannel = data?.conversations.byChannel.reduce((s, c) => s + c.count, 0) || 1;

  const kpis = data
    ? [
        { label: "Conversations", value: data.conversations.total, note: "last 30 days, all channels" },
        {
          label: "Resolved by AI",
          value: data.conversations.resolvedByAiRate === null ? "–" : `${data.conversations.resolvedByAiRate}%`,
          note: "no human needed",
        },
        { label: "Need a human now", value: data.conversations.waitingForHuman, note: "waiting in the inbox", alert: data.conversations.waitingForHuman > 0 },
        { label: "Call minutes", value: data.voice.minutes, note: `${data.voice.calls} calls handled` },
        { label: "Open tasks", value: data.actions.open, note: `${data.actions.bookings} booking requests` },
      ]
    : [];

  return (
    <div className="mx-auto max-w-[1240px] p-6 lg:p-10">
      <PageHeader title="Overview" subtitle="How your AI agent is doing across phone, SMS, WhatsApp and web chat." />

      {setup.loaded && setup.count < setup.total && (
        <Link to="/start" className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl border border-coral/50 bg-coral-soft p-5 hover:border-coral">
          <span className="min-w-0 flex-1">
            <span className="block font-bold">Finish setting up Aura</span>
            <span className="block text-sm text-muted">{setup.count} of {setup.total} steps done. A few minutes more and Aura answers the calls and chats you miss.</span>
          </span>
          <span className="text-sm font-semibold text-coral-deep">Continue setup →</span>
        </Link>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {kpis.map((k) => (
          <Card key={k.label} className={k.alert ? "border-amber-300 bg-amber-50" : ""}>
            <div className="p-5">
              <p className="text-sm text-muted">{k.label}</p>
              <p className="mt-1 text-[34px] font-extrabold leading-none tabular-nums">{k.value}</p>
              <p className="mt-2 text-xs text-muted">{k.note}</p>
            </div>
          </Card>
        ))}
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[2fr_1fr]">
        <Card>
          <div className="p-5">
            <h2 className="font-bold">Conversations per day</h2>
            <div className="mt-5 flex h-48 items-end gap-[3px]" role="img" aria-label="Bar chart of conversations per day, last 30 days">
              {data?.conversations.daily.map((d) => (
                <div key={d.day} className="group relative flex h-full flex-1 items-end">
                  <div
                    className="w-full rounded-t bg-coral/80 transition group-hover:bg-coral"
                    style={{ height: `${(d.count / max) * 100}%`, minHeight: d.count ? 3 : 0 }}
                  />
                  <span className="pointer-events-none absolute -top-7 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded bg-ink px-2 py-0.5 text-xs text-white group-hover:block">
                    {d.count} · {new Date(d.day).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}
                  </span>
                </div>
              ))}
            </div>
            <div className="mt-2 flex justify-between text-xs text-muted">
              <span>30 days ago</span>
              <span>Today</span>
            </div>
          </div>
        </Card>

        <Card>
          <div className="p-5">
            <h2 className="font-bold">By channel</h2>
            <ul className="mt-4 grid gap-4">
              {(["phone", "sms", "whatsapp", "webchat"] as const).map((ch) => {
                const count = data?.conversations.byChannel.find((c) => c.channel === ch)?.count ?? 0;
                return (
                  <li key={ch} className="grid gap-1.5">
                    <div className="flex items-center gap-2 text-sm">
                      <ChannelIcon type={ch} />
                      <span className="flex-1 font-medium">{CHANNEL_META[ch].label}</span>
                      <span className="tabular-nums text-muted">{count}</span>
                    </div>
                    <div className="h-2 rounded-full bg-paper">
                      <div className="h-2 rounded-full" style={{ width: `${(count / totalByChannel) * 100}%`, background: CHANNEL_META[ch].color }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </Card>
      </div>

      <Card className="mt-4">
        <div className="flex items-center justify-between border-b border-line p-5">
          <h2 className="font-bold">Waiting for your team</h2>
          <Link to="/inbox" className="text-sm font-semibold text-coral-deep hover:underline">Open inbox</Link>
        </div>
        {waiting.data?.length ? (
          <ul>
            {waiting.data.map((c) => (
              <li key={c.id} className="border-b border-line last:border-0">
                <Link to={`/inbox/${c.id}`} className="flex items-center gap-3 px-5 py-4 hover:bg-paper">
                  <ChannelIcon type={c.channel.type} />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{contactName(c.contact)}</p>
                    <p className="truncate text-sm text-muted">{c.handoverReason ?? c.lastMessage}</p>
                  </div>
                  <StatusBadge status={c.status} />
                  <span className="w-16 text-right text-xs text-muted">{timeAgo(c.lastMessageAt)}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="p-5 text-sm text-muted">Nobody is waiting. The AI is handling everything.</p>
        )}
      </Card>
    </div>
  );
}
