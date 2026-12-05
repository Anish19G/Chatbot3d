import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { api, tokenStore } from "../lib/api";
import { Button, ErrorText, Field, Input } from "../components/ui";

export function LoginPage() {
  const navigate = useNavigate();
  // "Start free" on the marketing site links here with ?signup=1.
  const [mode, setMode] = useState<"login" | "register">(() =>
    new URLSearchParams(window.location.search).has("signup") ? "register" : "login",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ accessToken: string }>(`/api/auth/${mode}`, { method: "POST", json: f });
      tokenStore.set(res.accessToken);
      navigate("/");
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-full lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden overflow-hidden bg-ink p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="flex items-center gap-2.5">
          <span className="h-7 w-7 rounded-full bg-[radial-gradient(circle_at_35%_35%,#ffd2b8,#ff6a3d_45%,#e8461b)]" />
          <span className="text-2xl font-extrabold">Aura</span>
        </div>
        <div className="absolute -right-24 top-1/2 h-[520px] w-[520px] -translate-y-1/2 rounded-full bg-[radial-gradient(circle_at_35%_35%,#ffd2b8,#ff6a3d_40%,#e8461b_70%,transparent_71%)] opacity-90 blur-[2px]" />
        <div className="relative max-w-md">
          <h1 className="text-5xl font-extrabold leading-[1.05]">Every call answered. Every message handled.</h1>
          <p className="mt-5 text-lg text-white/70">One AI agent for your phone line, SMS, WhatsApp and website chat, with your team one click away.</p>
        </div>
        <p className="relative text-sm text-white/50">Demo login: demo@aura.dev / demo-password</p>
      </div>

      <div className="grid place-items-center p-6">
        <form onSubmit={submit} className="grid w-full max-w-sm gap-4">
          <div className="mb-2">
            <h2 className="text-3xl font-extrabold">{mode === "login" ? "Welcome back" : "Create your workspace"}</h2>
            <p className="mt-1 text-muted">
              {mode === "login" ? "Log in to your customer service dashboard." : "Your AI agent is ready to test in under a minute."}
            </p>
          </div>
          {mode === "register" && (
            <>
              <Field label="Business name">
                <Input name="orgName" required minLength={2} autoComplete="organization" />
              </Field>
              <Field label="Your name">
                <Input name="name" required minLength={2} autoComplete="name" />
              </Field>
            </>
          )}
          <Field label="Email">
            <Input name="email" type="email" required autoComplete="email" defaultValue={mode === "login" ? "demo@aura.dev" : ""} />
          </Field>
          <Field label="Password" hint={mode === "register" ? "At least 8 characters." : undefined}>
            <Input
              name="password"
              type="password"
              required
              minLength={mode === "register" ? 8 : 1}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              defaultValue={mode === "login" ? "demo-password" : ""}
            />
          </Field>
          <ErrorText error={error} />
          <Button type="submit" disabled={busy} className="min-h-11">
            {busy ? "Please wait…" : mode === "login" ? "Log in" : "Create workspace"}
          </Button>
          <button
            type="button"
            className="text-sm text-muted underline-offset-4 hover:text-ink hover:underline"
            onClick={() => setMode(mode === "login" ? "register" : "login")}
          >
            {mode === "login" ? "New to Aura? Create a workspace" : "Already have an account? Log in"}
          </button>
        </form>
      </div>
    </div>
  );
}
