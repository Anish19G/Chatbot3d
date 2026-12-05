/**
 * AI agent settings: persona, greeting, voice, handover rules and hours.
 */
import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type Agent } from "../lib/api";
import { OwnerAlerts } from "../components/OwnerAlerts";
import { Button, Card, ErrorText, Field, Input, PageHeader, Textarea } from "../components/ui";

const DAYS = [
  ["mon", "Monday"], ["tue", "Tuesday"], ["wed", "Wednesday"], ["thu", "Thursday"],
  ["fri", "Friday"], ["sat", "Saturday"], ["sun", "Sunday"],
] as const;

/** A few natural-sounding Vapi voices. Any provider/voice id Vapi supports can be typed in. */
const VOICES = [
  { provider: "vapi", id: "Elliot", label: "Elliot — warm, relaxed (male)" },
  { provider: "vapi", id: "Savannah", label: "Savannah — friendly, bright (female)" },
  { provider: "vapi", id: "Rohan", label: "Rohan — calm, clear (male)" },
  { provider: "vapi", id: "Paige", label: "Paige — upbeat, professional (female)" },
];

export function AgentPage() {
  const qc = useQueryClient();
  const { data: agents } = useQuery({ queryKey: ["agents"], queryFn: () => api<Agent[]>("/api/agents") });
  const agent = agents?.[0];
  const [hours, setHours] = useState<Agent["businessHours"]>(null);
  const [saved, setSaved] = useState(false);
  const [notifyOn, setNotifyOn] = useState<Agent["notifyOn"]>({ calls: true, tasks: true, handovers: true });
  useEffect(() => {
    setHours(agent?.businessHours ?? null);
    if (agent?.notifyOn) setNotifyOn(agent.notifyOn);
  }, [agent]);

  const save = useMutation({
    mutationFn: (body: Partial<Agent>) => api<Agent>(`/api/agents/${agent!.id}`, { method: "PATCH", json: body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["agents"] });
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    },
  });

  if (!agent) return null;

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const [voiceProvider, voiceId] = f.voice.split(":");
    save.mutate({
      name: f.name,
      greeting: f.greeting,
      instructions: f.instructions,
      handoverRules: f.handoverRules || null,
      transferPhone: f.transferPhone || null,
      voiceProvider,
      voiceId,
      businessHours: hours,
      notifyPhone: f.notifyPhone || null,
      notifyVia: f.notifyVia === "whatsapp" ? "whatsapp" : "sms",
      notifyOn,
    });
  };

  const voiceValue = `${agent.voiceProvider}:${agent.voiceId}`;
  const knownVoice = VOICES.some((v) => `${v.provider}:${v.id}` === voiceValue);

  return (
    <div className="mx-auto max-w-[1000px] p-6 lg:p-10">
      <PageHeader title="AI agent" subtitle="One agent answers on every channel. Changes apply to the next message or call." />
      <form onSubmit={submit} className="grid gap-4" key={agent.id}>
        <Card>
          <div className="grid gap-5 p-6 md:grid-cols-2">
            <Field label="Agent name" hint="What it calls itself, e.g. 'This is Ava'.">
              <Input name="name" defaultValue={agent.name} required minLength={2} maxLength={40} />
            </Field>
            <Field label="Voice for phone calls">
              <select name="voice" defaultValue={voiceValue} className="w-full rounded-lg border border-line bg-white px-3 py-2.5">
                {!knownVoice && <option value={voiceValue}>{agent.voiceProvider} / {agent.voiceId}</option>}
                {VOICES.map((v) => (
                  <option key={v.id} value={`${v.provider}:${v.id}`}>{v.label}</option>
                ))}
              </select>
            </Field>
            <div className="md:col-span-2">
              <Field label="Greeting" hint="First thing said on a call or shown in chat.">
                <Input name="greeting" defaultValue={agent.greeting} required minLength={5} />
              </Field>
            </div>
            <div className="md:col-span-2">
              <Field label="Instructions" hint="Describe your business, tone and what the agent should and shouldn't do. Facts like prices belong in Knowledge.">
                <Textarea name="instructions" defaultValue={agent.instructions} rows={6} required minLength={10} />
              </Field>
            </div>
          </div>
        </Card>

        <Card>
          <div className="grid gap-5 p-6 md:grid-cols-2">
            <div className="md:col-span-2">
              <h2 className="font-bold">Handing over to your team</h2>
              <p className="text-sm text-muted">The agent always hands over when asked for a person, when someone is upset, or when it can't help.</p>
            </div>
            <Field label="Extra handover rules (optional)" hint="E.g. 'Always hand over for refunds or complaints about staff.'">
              <Textarea name="handoverRules" defaultValue={agent.handoverRules ?? ""} rows={3} />
            </Field>
            <Field label="Transfer calls to (optional)" hint="Live transfer number for phone handovers, e.g. +61290000000.">
              <Input name="transferPhone" defaultValue={agent.transferPhone ?? ""} pattern="^\+[1-9]\d{7,14}$" inputMode="tel" />
            </Field>
          </div>
        </Card>

        <Card>
          <div className="p-6">
            <h2 className="font-bold">Opening hours</h2>
            <p className="text-sm text-muted">The agent tells customers when you're open and when the team will reply.</p>
            <div className="mt-4 grid gap-2">
              {DAYS.map(([key, label]) => {
                const h = hours?.[key] ?? null;
                const set = (v: [string, string] | null) => setHours({ ...(hours ?? {}), [key]: v });
                return (
                  <div key={key} className="flex flex-wrap items-center gap-3">
                    <label className="flex w-36 items-center gap-2 text-sm font-medium">
                      <input type="checkbox" checked={!!h} onChange={(e) => set(e.target.checked ? ["09:00", "17:00"] : null)} className="h-4 w-4 accent-coral" />
                      {label}
                    </label>
                    {h ? (
                      <>
                        <Input type="time" value={h[0]} onChange={(e) => set([e.target.value, h[1]])} className="w-32" aria-label={`${label} opens`} />
                        <span className="text-muted">to</span>
                        <Input type="time" value={h[1]} onChange={(e) => set([h[0], e.target.value])} className="w-32" aria-label={`${label} closes`} />
                      </>
                    ) : (
                      <span className="text-sm text-muted">Closed</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </Card>

        <OwnerAlerts agent={agent} notifyOn={notifyOn} onNotifyOn={setNotifyOn} />

        <ErrorText error={save.error} />
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save changes"}</Button>
          {saved && <span className="text-sm font-medium text-emerald-700" role="status">Saved</span>}
        </div>
      </form>
    </div>
  );
}
