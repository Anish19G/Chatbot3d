/**
 * Aura web chat widget.
 *
 * Usage on any website:
 *   <script src="https://api.example.com/widget.js" data-aura-key="wc_..." async></script>
 *
 * - Renders inside a Shadow DOM so the host site's CSS can't break it.
 * - Talks to the public web chat API on the same origin as the script.
 * - Remembers the visitor (localStorage) so the conversation survives reloads.
 * - Polls for replies from human team members after a handover.
 */

interface Msg {
  id?: string;
  author: "contact" | "ai" | "human" | "system";
  body: string;
  createdAt?: string;
}

const script = document.currentScript as HTMLScriptElement | null;
const KEY = script?.dataset.auraKey;
const API = script ? new URL(script.src).origin : "";
const COLOR = script?.dataset.auraColor ?? "#ff6a3d";
const STORE = `aura:${KEY}`;

if (!KEY) {
  console.warn("[Aura] Missing data-aura-key on the widget script tag.");
} else {
  init(KEY);
}

function init(key: string) {
  const host = document.createElement("div");
  host.id = "aura-chat";
  document.body.appendChild(host);
  const root = host.attachShadow({ mode: "open" });

  root.innerHTML = `
  <style>
    :host { all: initial; }
    * { box-sizing: border-box; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }
    .launcher { position: fixed; right: 20px; bottom: 20px; z-index: 2147483000; display: flex; align-items: center; gap: 10px;
      min-height: 54px; padding: 0 20px 0 14px; border: 0; border-radius: 999px; background: #16131c; color: #fff;
      font-size: 15px; font-weight: 600; cursor: pointer; box-shadow: 0 10px 30px rgba(0,0,0,.25); }
    .orb { width: 28px; height: 28px; border-radius: 50%; background: radial-gradient(circle at 35% 35%, #ffd2b8, ${COLOR} 50%, #b8401e); }
    .panel { position: fixed; right: 20px; bottom: 88px; z-index: 2147483000; width: min(380px, calc(100vw - 32px));
      height: min(560px, calc(100vh - 120px)); display: none; flex-direction: column; overflow: hidden;
      border-radius: 18px; background: #fff; color: #16131c; box-shadow: 0 24px 70px rgba(0,0,0,.28); }
    .panel.open { display: flex; }
    header { display: flex; align-items: center; gap: 10px; padding: 14px 16px; background: #16131c; color: #fff; }
    header strong { display: block; font-size: 15px; }
    header span { font-size: 12px; opacity: .7; }
    header button { margin-left: auto; background: none; border: 0; color: #fff; font-size: 20px; cursor: pointer; min-width: 36px; min-height: 36px; }
    .log { flex: 1; overflow-y: auto; padding: 14px; display: flex; flex-direction: column; gap: 8px; background: #f7f5f2; }
    .m { max-width: 82%; padding: 9px 13px; border-radius: 15px; font-size: 14.5px; line-height: 1.45; white-space: pre-wrap; word-wrap: break-word; }
    .contact { align-self: flex-end; background: ${COLOR}; color: #16131c; border-bottom-right-radius: 4px; }
    .ai, .human { align-self: flex-start; background: #fff; border-bottom-left-radius: 4px; }
    .human { border-left: 3px solid #2f6fed; }
    .system { align-self: center; font-size: 12px; color: #6f6860; }
    form { display: flex; gap: 8px; padding: 10px; border-top: 1px solid #e7e2dc; }
    input { flex: 1; min-height: 44px; padding: 0 12px; border: 1px solid #e7e2dc; border-radius: 10px; font-size: 16px; }
    input:focus { outline: 2px solid #2f6fed; outline-offset: 0; }
    form button { min-width: 64px; border: 0; border-radius: 10px; background: #16131c; color: #fff; font-weight: 600; cursor: pointer; }
    form button:disabled { opacity: .5; }
    .foot { text-align: center; font-size: 11px; color: #6f6860; padding: 0 0 8px; }
    @media (max-width: 520px) { .panel { right: 0; bottom: 0; width: 100vw; height: 100vh; border-radius: 0; } }
  </style>
  <button class="launcher" aria-expanded="false"><span class="orb"></span><span class="label">Chat with us</span></button>
  <div class="panel" role="dialog" aria-label="Chat">
    <header><span class="orb"></span><div><strong class="title">Chat</strong><span>Usually replies instantly</span></div>
      <button class="close" aria-label="Close chat">×</button></header>
    <div class="log" aria-live="polite"></div>
    <form><input aria-label="Message" placeholder="Type your message…" maxlength="1000" autocomplete="off" />
      <button type="submit">Send</button></form>
    <div class="foot">AI assistant · a team member can join anytime</div>
  </div>`;

  const $ = <T extends Element>(s: string) => root.querySelector(s) as T;
  const launcher = $<HTMLButtonElement>(".launcher");
  const panel = $<HTMLDivElement>(".panel");
  const log = $<HTMLDivElement>(".log");
  const form = $<HTMLFormElement>("form");
  const input = $<HTMLInputElement>("input");
  const sendBtn = $<HTMLButtonElement>("form button");

  let state = load();
  let started = false;
  let pollTimer: number | undefined;

  function load(): { visitorId?: string; messages: Msg[]; lastAt?: string } {
    try {
      return JSON.parse(localStorage.getItem(STORE) || "") || { messages: [] };
    } catch {
      return { messages: [] };
    }
  }
  function save() {
    try {
      localStorage.setItem(STORE, JSON.stringify({ ...state, messages: state.messages.slice(-50) }));
    } catch {
      /* storage unavailable: chat still works for this page view */
    }
  }

  function render() {
    log.replaceChildren(
      ...state.messages.map((m) => {
        const el = document.createElement("div");
        el.className = `m ${m.author}`;
        el.textContent = m.body; // never innerHTML: messages are untrusted text
        return el;
      }),
    );
    log.scrollTop = log.scrollHeight;
  }
  function push(m: Msg) {
    state.messages.push(m);
    if (m.createdAt) state.lastAt = m.createdAt;
    save();
    render();
  }

  async function call<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${API}/public/webchat/${encodeURIComponent(key)}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json" },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || "Something went wrong");
    return data as T;
  }

  async function start() {
    if (started) return;
    started = true;
    const s = await call<{ visitorId: string; greeting: string; agentName: string; orgName?: string }>("/sessions", {
      method: "POST",
      body: JSON.stringify(state.visitorId ? { visitorId: state.visitorId } : {}),
    });
    $<HTMLElement>(".title").textContent = s.orgName ?? s.agentName;
    state.visitorId = s.visitorId;
    if (!state.messages.length) push({ author: "ai", body: s.greeting });
    save();
    render();
    poll();
  }

  async function poll() {
    clearTimeout(pollTimer);
    if (!state.visitorId || !panel.classList.contains("open")) return;
    try {
      const qs = new URLSearchParams({ visitorId: state.visitorId, ...(state.lastAt ? { after: state.lastAt } : {}) });
      const r = await call<{ messages: Msg[]; conversationStatus?: string }>(`/messages?${qs}`);
      for (const m of r.messages) {
        if (m.author === "human" || m.author === "system") push(m);
        else if (m.createdAt) state.lastAt = m.createdAt;
      }
      save();
      // Poll faster while a person is handling the chat.
      const busy = r.conversationStatus === "human_active" || r.conversationStatus === "handover";
      pollTimer = window.setTimeout(poll, busy ? 3000 : 15000);
    } catch {
      pollTimer = window.setTimeout(poll, 20000);
    }
  }

  launcher.addEventListener("click", () => {
    const open = panel.classList.toggle("open");
    launcher.setAttribute("aria-expanded", String(open));
    if (open) {
      start().catch((e) => push({ author: "system", body: e.message }));
      poll();
      input.focus();
    }
  });
  $<HTMLButtonElement>(".close").addEventListener("click", () => {
    panel.classList.remove("open");
    launcher.setAttribute("aria-expanded", "false");
    launcher.focus();
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text || !state.visitorId) return;
    input.value = "";
    sendBtn.disabled = true;
    push({ author: "contact", body: text });
    try {
      const r = await call<{ reply: Msg | null }>("/messages", {
        method: "POST",
        body: JSON.stringify({ visitorId: state.visitorId, text }),
      });
      if (r.reply) push({ ...r.reply, author: "ai" });
      poll();
    } catch (err) {
      push({ author: "system", body: (err as Error).message });
    } finally {
      sendBtn.disabled = false;
      input.focus();
    }
  });

  render();
}
