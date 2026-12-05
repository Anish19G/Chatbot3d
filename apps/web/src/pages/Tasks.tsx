import { useState } from "react";
import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Check, Headphones, PhoneCall } from "lucide-react";
import { api, type ActionItem } from "../lib/api";
import { Button, Card, Empty, PageHeader, cx, timeAgo } from "../components/ui";

const TYPE = {
  booking_request: { label: "Booking request", icon: CalendarClock },
  callback: { label: "Callback", icon: PhoneCall },
  handover: { label: "Handover", icon: Headphones },
  follow_up: { label: "Follow-up", icon: Check },
} as const;

export function TasksPage() {
  const qc = useQueryClient();
  const [status, setStatus] = useState<"open" | "done">("open");
  const { data } = useQuery({ queryKey: ["actions", status], queryFn: () => api<ActionItem[]>(`/api/actions?status=${status}`) });
  const update = useMutation({
    mutationFn: ({ id, s }: { id: string; s: string }) => api(`/api/actions/${id}`, { method: "PATCH", json: { status: s } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["actions"] }),
  });

  return (
    <div className="mx-auto max-w-[1000px] p-6 lg:p-10">
      <PageHeader title="Tasks" subtitle="Bookings, callbacks and handovers the AI created for your team." />
      <div className="mb-4 flex gap-1.5">
        {(["open", "done"] as const).map((s) => (
          <button
            key={s}
            onClick={() => setStatus(s)}
            className={cx("min-h-9 rounded-full px-4 text-sm font-medium capitalize", status === s ? "bg-ink text-white" : "bg-white text-muted ring-1 ring-line")}
          >
            {s}
          </button>
        ))}
      </div>
      <Card>
        {data?.length ? (
          <ul>
            {data.map((a) => {
              const T = TYPE[a.type];
              const p = a.payload as Record<string, string | null>;
              return (
                <li key={a.id} className="flex flex-wrap items-start gap-4 border-b border-line p-5 last:border-0">
                  <span className="grid h-10 w-10 place-items-center rounded-full bg-coral-soft text-coral-deep"><T.icon size={18} /></span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">
                      {T.label} · {a.contact?.name ?? p.name ?? a.contact?.phone ?? "Unknown"}
                    </p>
                    <p className="mt-0.5 text-sm text-muted">
                      {a.type === "booking_request" && `${p.service ?? "Appointment"} · ${p.preferred_time} · ${p.phone}`}
                      {a.type === "callback" && `${p.reason} · ${p.phone}${p.preferred_time ? ` · ${p.preferred_time}` : ""}`}
                      {a.type === "handover" && p.reason}
                      {p.notes ? ` · ${p.notes}` : ""}
                    </p>
                    <p className="mt-1 text-xs text-muted">
                      {timeAgo(a.createdAt)}
                      {a.conversationId && (
                        <> · <Link className="font-semibold text-coral-deep hover:underline" to={`/inbox/${a.conversationId}`}>View conversation</Link></>
                      )}
                    </p>
                  </div>
                  {status === "open" ? (
                    <Button variant="secondary" onClick={() => update.mutate({ id: a.id, s: "done" })}><Check size={16} /> Mark done</Button>
                  ) : (
                    <Button variant="ghost" onClick={() => update.mutate({ id: a.id, s: "open" })}>Reopen</Button>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <Empty title={status === "open" ? "All caught up" : "No finished tasks yet"} />
        )}
      </Card>
    </div>
  );
}
