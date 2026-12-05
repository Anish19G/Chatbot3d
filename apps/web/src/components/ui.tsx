/**
 * Small shared UI kit (Tailwind). Kept in one file so the look stays
 * consistent: buttons, inputs, cards, badges, modal, empty state.
 */
import { useEffect, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from "react";
import { Copy, Globe, MessageCircle, MessageSquare, Phone, X } from "lucide-react";
import type { ChannelType, ConversationStatus } from "../lib/api";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

type Variant = "primary" | "secondary" | "ghost" | "danger";
export function Button({
  variant = "primary",
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      {...props}
      className={cx(
        "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50",
        variant === "primary" && "bg-coral text-ink hover:bg-[#ff8358]",
        variant === "secondary" && "border border-line bg-white text-ink hover:border-ink/30",
        variant === "ghost" && "text-muted hover:bg-ink/5 hover:text-ink",
        variant === "danger" && "border border-red-200 bg-white text-red-700 hover:bg-red-50",
        className,
      )}
    />
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="grid gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </label>
  );
}

const inputCls =
  "w-full rounded-lg border border-line bg-white px-3 py-2.5 text-[15px] outline-none transition focus:border-signal focus:ring-2 focus:ring-signal/15";
export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx(inputCls, p.className)} />;
export const Textarea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => (
  <textarea {...p} className={cx(inputCls, "leading-relaxed", p.className)} />
);

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cx("rounded-2xl border border-line bg-white", className)}>{children}</section>;
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[28px] font-extrabold leading-tight tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 max-w-2xl text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex gap-2">{actions}</div>}
    </header>
  );
}

const STATUS: Record<ConversationStatus, { label: string; cls: string }> = {
  ai_active: { label: "AI handling", cls: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  handover: { label: "Needs a human", cls: "bg-amber-50 text-amber-800 ring-amber-300" },
  human_active: { label: "With team", cls: "bg-blue-50 text-blue-700 ring-blue-200" },
  closed: { label: "Closed", cls: "bg-stone-100 text-stone-600 ring-stone-200" },
};
export function StatusBadge({ status }: { status: ConversationStatus }) {
  const s = STATUS[status];
  return <span className={cx("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ring-1", s.cls)}>{s.label}</span>;
}

export const CHANNEL_META: Record<ChannelType, { label: string; icon: typeof Phone; color: string }> = {
  phone: { label: "Phone", icon: Phone, color: "#ff6a3d" },
  sms: { label: "SMS", icon: MessageSquare, color: "#2f6fed" },
  whatsapp: { label: "WhatsApp", icon: MessageCircle, color: "#1f9d55" },
  webchat: { label: "Web chat", icon: Globe, color: "#8a5cf6" },
};
export function ChannelIcon({ type, size = 16 }: { type: ChannelType; size?: number }) {
  const m = CHANNEL_META[type];
  const Icon = m.icon;
  return (
    <span className="inline-flex shrink-0 items-center justify-center rounded-full" style={{ color: m.color }} title={m.label}>
      <Icon size={size} aria-label={m.label} />
    </span>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/40 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-xl font-bold">{title}</h2>
          <button onClick={onClose} className="rounded-lg p-2 text-muted hover:bg-ink/5" aria-label="Close">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Empty({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="grid place-items-center gap-2 px-6 py-14 text-center">
      <p className="font-semibold">{title}</p>
      {body && <p className="max-w-sm text-sm text-muted">{body}</p>}
      {action}
    </div>
  );
}

/** A value in a code box with a Copy button (label optional). */
export function CopyRow({ label, value }: { label?: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="grid gap-1">
      {label && <span className="text-xs font-semibold text-muted">{label}</span>}
      <div className="flex items-stretch gap-2">
        <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap rounded-lg bg-paper px-3 py-2 text-[13px]">{value}</code>
        <Button
          variant="secondary"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            } catch {
              /* clipboard blocked: the text is still selectable */
            }
          }}
        >
          <Copy size={14} /> {copied ? "Copied" : "Copy"}
        </Button>
      </div>
    </div>
  );
}

export function ErrorText({ error }: { error: unknown }) {
  if (!error) return null;
  return <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{(error as Error).message}</p>;
}

export function timeAgo(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "short" });
}

export function contactName(c: { name: string | null; phone: string | null }) {
  return c.name ?? c.phone ?? "Website visitor";
}
