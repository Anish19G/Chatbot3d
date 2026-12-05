/**
 * Owner alerts: texts a summary to the owner's own phone when the AI answers
 * a call, takes a booking, or hands over. Part of the AI agent form (the
 * phone, channel and switches are saved with "Save changes").
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type Agent, type OwnerAlert } from "../lib/api";
import { Button, Card, Field, Input, cx, timeAgo } from "./ui";

const EVENTS: { key: keyof Agent["notifyOn"]; label: string; hint: string }[] = [
  { key: "calls", label: "After every call", hint: "Who called, a short summary, and any booking or callback." },
  { key: "tasks", label: "New booking or callback", hint: "From website chat, SMS or WhatsApp." },
  { key: "handovers", label: "When someone needs a person", hint: "With the reason and a link to reply." },
];

const STATUS: Record<OwnerAlert["status"], string> = {
  sent: "text-emerald-700",
  simulated: "text-amber-700",
  failed: "text-red-700",
  sending: "text-muted",
};

export function OwnerAlerts({
  agent,
  notifyOn,
  onNotifyOn,
}: {
  agent: Agent;
  notifyOn: Agent["notifyOn"];
  onNotifyOn: (v: Agent["notifyOn"]) => void;
}) {
  const qc = useQueryClient();
  const { data: alerts } = useQuery({
    queryKey: ["notifications"],
    queryFn: () => api<OwnerAlert[]>("/api/notifications"),
    refetchInterval: 15_000,
  });
  const test = useMutation({
    mutationFn: () => api<{ ok: boolean; error?: string }>("/api/notifications/test", { method: "POST" }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });

  return (
    <Card>
      <div className="grid gap-5 p-6 md:grid-cols-2">
        <div className="md:col-span-2">
          <h2 className="font-bold">Owner alerts</h2>
          <p className="text-sm text-muted">
            Get a text with a summary when your agent handles something, so you don't need the dashboard open. Sent from your Aura number.
          </p>
        </div>
        <Field label="Your mobile" hint="International format, e.g. +61412345678. Leave empty to turn alerts off.">
          <Input name="notifyPhone" defaultValue={agent.notifyPhone ?? ""} pattern="^\+[1-9]\d{7,14}$" inputMode="tel" placeholder="+614…" />
        </Field>
        <Field label="Send by">
          <select name="notifyVia" defaultValue={agent.notifyVia} className="w-full rounded-lg border border-line bg-white px-3 py-2.5">
            <option value="sms">SMS</option>
            <option value="whatsapp">WhatsApp</option>
          </select>
        </Field>
        <fieldset className="grid gap-3 md:col-span-2">
          <legend className="mb-2 text-sm font-semibold">Text me</legend>
          {EVENTS.map((e) => (
            <label key={e.key} className="flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 accent-coral"
                checked={notifyOn[e.key]}
                onChange={(ev) => onNotifyOn({ ...notifyOn, [e.key]: ev.target.checked })}
              />
              <span>
                <span className="font-medium">{e.label}</span>
                <span className="block text-muted">{e.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>

        <div className="flex flex-wrap items-center gap-3 md:col-span-2">
          <Button type="button" variant="secondary" disabled={test.isPending || !agent.notifyPhone} onClick={() => test.mutate()}>
            {test.isPending ? "Sending…" : "Send a test alert"}
          </Button>
          <span className="text-sm text-muted">
            {!agent.notifyPhone
              ? "Save your mobile first."
              : test.data?.error ?? (test.data?.ok ? "Test sent. Check your phone (or the list below)." : "")}
          </span>
        </div>

        {!!alerts?.length && (
          <div className="md:col-span-2">
            <h3 className="mb-2 text-sm font-semibold">Recent alerts</h3>
            <ul className="grid gap-2">
              {alerts.map((a) => (
                <li key={a.id} className="rounded-xl bg-paper p-3 text-sm">
                  <p className="mb-1 text-xs text-muted">
                    <span className={cx("font-semibold", STATUS[a.status])}>
                      {a.status === "simulated" ? "not sent (Twilio not connected)" : a.status}
                    </span>{" "}
                    · {a.via === "sms" ? "SMS" : "WhatsApp"} to {a.to} · {timeAgo(a.createdAt)}
                  </p>
                  <p className="whitespace-pre-wrap">{a.body}</p>
                  {a.error && <p className="mt-1 text-xs text-red-700">{a.error}</p>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Card>
  );
}
