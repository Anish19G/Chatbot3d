import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { api, type Channel, type ChannelType } from "../lib/api";
import { Button, CHANNEL_META, Card, ChannelIcon, CopyRow, ErrorText, Field, Input, Modal, PageHeader } from "../components/ui";

export function ChannelsPage() {
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const { data } = useQuery({ queryKey: ["channels"], queryFn: () => api<Channel[]>("/api/channels") });
  const toggle = useMutation({
    mutationFn: (c: Channel) => api(`/api/channels/${c.id}`, { method: "PATCH", json: { enabled: !c.enabled } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["channels"] }),
  });

  return (
    <div className="mx-auto max-w-[1100px] p-6 lg:p-10">
      <PageHeader
        title="Channels"
        subtitle="Where customers reach you. Every channel is answered by the same AI agent and lands in one inbox."
        actions={<Button onClick={() => setAdding(true)}><Plus size={16} /> Add channel</Button>}
      />
      <div className="grid gap-4">
        {data?.map((c) => (
          <Card key={c.id}>
            <div className="flex flex-wrap items-center gap-3 border-b border-line p-5">
              <ChannelIcon type={c.type} size={20} />
              <div className="min-w-0 flex-1">
                <p className="font-bold">{c.name}</p>
                <p className="text-sm text-muted">
                  {CHANNEL_META[c.type].label} · <span className="tabular-nums">{c.type === "webchat" ? "Website widget" : c.address}</span>
                </p>
              </div>
              <label className="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={c.enabled} onChange={() => toggle.mutate(c)} className="h-4 w-4 accent-coral" />
                {c.enabled ? "Live" : "Paused"}
              </label>
            </div>
            <div className="grid gap-3 p-5 text-sm">
              <p className="text-muted">{c.setup.instructions}</p>
              {c.setup.embedSnippet && <CopyRow label="Embed code" value={c.setup.embedSnippet} />}
              {c.setup.webhookUrl && <CopyRow label="Incoming message webhook" value={c.setup.webhookUrl} />}
              {c.setup.statusCallbackUrl && <CopyRow label="Status callback" value={c.setup.statusCallbackUrl} />}
              {c.setup.serverUrl && <CopyRow label="Vapi server URL" value={c.setup.serverUrl} />}
              {c.type === "phone" && (
                <p className="text-xs text-muted">Vapi phone number id: <code>{c.externalId ?? "not set"}</code></p>
              )}
            </div>
          </Card>
        ))}
      </div>
      {adding && <AddChannel onClose={() => setAdding(false)} />}
    </div>
  );
}

function AddChannel({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [type, setType] = useState<ChannelType>("sms");
  const add = useMutation({
    mutationFn: (body: Record<string, string>) => api("/api/channels", { method: "POST", json: body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["channels"] });
      onClose();
    },
  });
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    if (!f.externalId) delete f.externalId;
    if (type === "webchat") delete f.address;
    add.mutate({ ...f, type });
  };
  return (
    <Modal title="Add a channel" onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Channel type">
          {(Object.keys(CHANNEL_META) as ChannelType[]).map((t) => (
            <button
              type="button"
              key={t}
              role="radio"
              aria-checked={type === t}
              onClick={() => setType(t)}
              className={`flex min-h-12 items-center justify-center gap-2 rounded-xl border text-sm font-semibold ${type === t ? "border-coral bg-coral-soft" : "border-line"}`}
            >
              <ChannelIcon type={t} /> {CHANNEL_META[t].label}
            </button>
          ))}
        </div>
        <Field label="Name">
          <Input name="name" required minLength={2} placeholder={type === "webchat" ? "Website chat" : "Main line"} />
        </Field>
        {type !== "webchat" && (
          <Field label={type === "whatsapp" ? "WhatsApp sender number" : "Twilio phone number"} hint="International format, e.g. +61480001111">
            <Input name="address" required pattern="^\+[1-9]\d{7,14}$" inputMode="tel" />
          </Field>
        )}
        {type === "phone" && (
          <Field label="Vapi phone number id" hint="From Vapi > Phone Numbers after importing your Twilio number.">
            <Input name="externalId" />
          </Field>
        )}
        <ErrorText error={add.error} />
        <Button type="submit" disabled={add.isPending}>Add channel</Button>
      </form>
    </Modal>
  );
}
