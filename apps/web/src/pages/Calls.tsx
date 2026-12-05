import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PhoneIncoming, PhoneOutgoing, PhoneForwarded } from "lucide-react";
import { api, type Call } from "../lib/api";
import { Button, Card, Empty, ErrorText, Field, Input, Modal, PageHeader, Textarea, timeAgo } from "../components/ui";

const fmt = (s: number | null) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "–");

export function CallsPage() {
  const [dialing, setDialing] = useState(false);
  const { data } = useQuery({ queryKey: ["calls"], queryFn: () => api<Call[]>("/api/calls") });

  return (
    <div className="mx-auto max-w-[1240px] p-6 lg:p-10">
      <PageHeader
        title="Calls"
        subtitle="Every inbound and outbound call the AI handled, with summaries and recordings."
        actions={<Button onClick={() => setDialing(true)}><PhoneForwarded size={16} /> New outbound call</Button>}
      />
      <Card>
        {data?.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line text-xs uppercase text-muted">
                <tr>
                  <th className="px-5 py-3 font-semibold">Customer</th>
                  <th className="px-5 py-3 font-semibold">Summary</th>
                  <th className="px-5 py-3 text-right font-semibold">Length</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 text-right font-semibold">When</th>
                </tr>
              </thead>
              <tbody>
                {data.map((c) => (
                  <tr key={c.id} className="border-b border-line last:border-0 hover:bg-paper">
                    <td className="px-5 py-4">
                      <Link to={`/inbox/${c.conversationId}`} className="flex items-center gap-2 font-semibold hover:underline">
                        {c.direction === "inbound" ? <PhoneIncoming size={15} className="text-coral-deep" /> : <PhoneOutgoing size={15} className="text-signal" />}
                        {c.contactName ?? (c.direction === "inbound" ? c.fromNumber : c.toNumber)}
                      </Link>
                      <p className="ml-6 text-xs text-muted">{c.direction === "inbound" ? c.fromNumber : c.toNumber}</p>
                    </td>
                    <td className="max-w-md px-5 py-4 text-muted">{c.summary ?? c.purpose ?? "–"}</td>
                    <td className="whitespace-nowrap px-5 py-4 text-right tabular-nums">{fmt(c.durationSeconds)}</td>
                    <td className="px-5 py-4 capitalize">{c.status.replaceAll("-", " ")}</td>
                    <td className="whitespace-nowrap px-5 py-4 text-right text-muted">{timeAgo(c.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="No calls yet" body="Connect a phone number on the Channels page, or start an outbound call." />
        )}
      </Card>
      {dialing && <OutboundDialog onClose={() => setDialing(false)} />}
    </div>
  );
}

function OutboundDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const call = useMutation({
    mutationFn: (body: Record<string, string>) => api<Call & { simulated: boolean }>("/api/calls/outbound", { method: "POST", json: body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["calls"] }),
  });

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    if (!f.name) delete f.name;
    call.mutate(f);
  };

  return (
    <Modal title="New outbound call" onClose={onClose}>
      {call.data ? (
        <div className="grid gap-4">
          <p>
            {call.data.simulated
              ? "Call created in simulated mode (no Vapi key is configured), so no phone actually rang."
              : "Calling now. The call will appear in the list and update live."}
          </p>
          <Button onClick={onClose}>Done</Button>
        </div>
      ) : (
        <form onSubmit={submit} className="grid gap-4">
          <Field label="Phone number" hint="International format, e.g. +61412345678">
            <Input name="to" required pattern="^\+[1-9]\d{7,14}$" inputMode="tel" />
          </Field>
          <Field label="Customer name (optional)">
            <Input name="name" />
          </Field>
          <Field label="What should the AI do on this call?" hint="E.g. confirm tomorrow's 10am appointment and offer to reschedule.">
            <Textarea name="purpose" required minLength={5} rows={3} />
          </Field>
          <ErrorText error={call.error} />
          <Button type="submit" disabled={call.isPending}>{call.isPending ? "Starting…" : "Start call"}</Button>
        </form>
      )}
    </Modal>
  );
}
