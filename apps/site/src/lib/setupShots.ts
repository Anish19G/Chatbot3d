/**
 * Drawn "screenshots" for the /setup guide: the Aura dashboard and a phone,
 * as SVG strings with coral numbered arrows. They're drawings, not photos,
 * so they never go stale when a pixel changes; labels match the dashboard.
 * Every value comes from SAMPLE below (static text, escaped).
 */

export const SAMPLE = {
  business: "Bright Dental",
  auraNumber: "+61480001111",
  auraLocal: "0480 001 111",
  dashboard: "app.aura.example",
  login: "you@yourbusiness.com.au",
  transfer: "+61 2 5550 1234",
  snippet: '<script src="https://api.aura.example/widget.js" data-aura-key="wc_your_key" async></script>',
};

const esc = (v: string) =>
  v.replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[m]!);

const CO = "#e8461b", INK = "#16131c", PAPER = "#f7f5f2", LINE = "#d9d3cc", MUT = "#6f6860";

type TOpts = { fs?: number; fw?: number; c?: string; a?: "start" | "middle" | "end"; mono?: boolean };
const T = (x: number, y: number, s: string, o: TOpts = {}) =>
  `<text x="${x}" y="${y}" font-size="${o.fs ?? 13}" font-weight="${o.fw ?? 400}" fill="${o.c ?? INK}" text-anchor="${o.a ?? "start"}"${o.mono ? ' font-family="ui-monospace,Consolas,monospace"' : ""}>${s}</text>`;

type ROpts = { rx?: number; s?: string; sw?: number; op?: number; dash?: boolean };
const R = (x: number, y: number, w: number, h: number, f: string, o: ROpts = {}) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${o.rx ?? 8}" fill="${f}"${o.s ? ` stroke="${o.s}" stroke-width="${o.sw ?? 1}"` : ""}${o.op != null ? ` opacity="${o.op}"` : ""}${o.dash ? ' stroke-dasharray="6 4"' : ""}/>`;

const svg = (id: string, w: number, h: number, body: string, label: string) =>
  `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}"><defs><marker id="ah-${id}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="${CO}"/></marker></defs>${body.replaceAll("url(#ah)", `url(#ah-${id})`)}</svg>`;

const badge = (n: number, bx: number, by: number, tx?: number, ty?: number) => {
  let o = "";
  if (tx != null && ty != null) {
    const dx = tx - bx, dy = ty - by, d = Math.hypot(dx, dy) || 1;
    o += `<line x1="${bx + (dx / d) * 15}" y1="${by + (dy / d) * 15}" x2="${tx}" y2="${ty}" stroke="${CO}" stroke-width="2.5" marker-end="url(#ah)"/>`;
  }
  return o + `<circle cx="${bx}" cy="${by}" r="14" fill="${CO}" stroke="#fff" stroke-width="3"/>` + T(bx, by + 5, String(n), { fs: 15, fw: 800, c: "#fff", a: "middle" });
};
const hl = (x: number, y: number, w: number, h: number) => R(x, y, w, h, "none", { s: CO, sw: 2.5, dash: true, rx: 9 });

const browser = (w: number, h: number, url: string) =>
  R(1, 1, w - 2, h - 2, PAPER, { s: LINE, rx: 12 }) +
  `<path d="M1 13a12 12 0 0 1 12-12h${w - 26}a12 12 0 0 1 12 12v18H1z" fill="#ebe6e0"/>` +
  [18, 36, 54].map((x) => `<circle cx="${x}" cy="16" r="5" fill="#cfc8c0"/>`).join("") +
  R(78, 7, Math.min(380, w - 100), 18, "#fff", { rx: 9 }) + T(92, 20, esc(url), { fs: 11, c: MUT });

const NAV = ["Get started", "Overview", "Inbox", "Calls", "Tasks", "Knowledge", "AI agent", "Channels", "Test your AI"];
const navY = (l: string) => 84 + NAV.indexOf(l) * 30;
const sidebar = (h: number, active: string) =>
  R(1, 31, 150, h - 32, INK, { rx: 0 }) + `<circle cx="24" cy="56" r="9" fill="#ff6a3d"/>` + T(40, 61, "Aura", { fs: 17, fw: 800, c: "#fff" }) +
  NAV.map((l) => {
    const y = navY(l), on = l === active;
    return (on ? R(10, y - 19, 132, 27, "#2a2532", { rx: 7 }) : "") + T(24, y, l, { fs: 13, fw: on ? 700 : 400, c: on ? "#fff" : "#b9b1a8" });
  }).join("");
const title = (t: string, sub: string) => T(176, 72, t, { fs: 22, fw: 800 }) + T(176, 92, sub, { fs: 12, c: MUT });
const field = (x: number, y: number, w: number, label: string, val: string, h = 32) =>
  T(x, y, label, { fs: 12, fw: 700 }) + R(x, y + 8, w, h, "#fff", { s: LINE, rx: 7 }) + T(x + 10, y + 8 + h / 2 + 5, val, { fs: 13 });
const btn = (x: number, y: number, w: number, label: string) => R(x, y, w, 32, "#ff6a3d", { rx: 8 }) + T(x + w / 2, y + 21, label, { fs: 13, fw: 700, a: "middle" });
const navMark = (l: string) => hl(8, navY(l) - 21, 140, 32) + badge(1, 128, navY(l) - 5);

const B = esc(SAMPLE.business);
const D = SAMPLE.dashboard;

export const shots = {
  login: svg("login", 720, 400,
    browser(720, 400, D + "/login") +
    R(230, 60, 300, 300, "#fff", { s: LINE, rx: 14 }) + T(254, 104, "Welcome back", { fs: 22, fw: 800 }) +
    field(254, 130, 252, "Email", esc(SAMPLE.login)) + field(254, 194, 252, "Password", "••••••••••") + btn(254, 262, 252, "Log in") +
    badge(1, 175, 154, 250, 154) + badge(2, 175, 218, 250, 218) + badge(3, 175, 278, 250, 278),
    "Aura login screen"),

  start: svg("start", 720, 440,
    browser(720, 440, D + "/start") + sidebar(440, "Get started") +
    title("Get started", "Six steps to have Aura answer the calls and chats you miss.") +
    R(176, 108, 526, 46, "#fff", { s: LINE, rx: 12 }) + T(192, 128, "2 of 6 done", { fs: 13, fw: 700 }) +
    R(192, 138, 494, 6, "#efeae4", { rx: 3 }) + R(192, 138, 165, 6, "#ff6a3d", { rx: 3 }) +
    [["Add your business information", true], ["Choose the name, voice and greeting", true], ["Try your assistant", false], ["Your Aura phone number", false], ["Forward missed calls to Aura", false]]
      .map(([t, done], i) => {
        const y = 166 + i * 52, open = i === 2;
        return R(176, y, 526, 44, "#fff", { s: open ? "#ff9a78" : LINE, sw: open ? 2 : 1, rx: 12 }) +
          `<circle cx="200" cy="${y + 22}" r="13" fill="${done ? "#10b981" : open ? "#ff6a3d" : "#efeae4"}"/>` +
          T(200, y + 27, done ? "✓" : String(i + 1), { fs: 13, fw: 800, c: done ? "#fff" : INK, a: "middle" }) +
          T(224, y + 27, t as string, { fs: 14, fw: 700, c: done ? MUT : INK });
      }).join("") +
    navMark("Get started") + badge(2, 686, 131) + badge(3, 686, 270),
    "Get started checklist in the Aura dashboard"),

  knowledge: svg("know", 720, 460,
    browser(720, 460, D + "/knowledge") + sidebar(460, "Knowledge") +
    title("Knowledge", "What your AI knows. It answers only from these documents.") + btn(590, 52, 112, "+ Add document") +
    ["Opening hours", "Services and prices", "Parking and location"].map((t, i) => R(176, 116 + i * 48, 526, 40, "#fff", { s: LINE }) + T(192, 141 + i * 48, t, { fs: 14, fw: 600 })).join("") +
    R(151, 104, 568, 355, INK, { rx: 0, op: 0.38 }) +
    R(300, 150, 400, 290, "#fff", { rx: 14 }) + T(320, 182, "Add document", { fs: 17, fw: 800 }) +
    field(320, 198, 360, "Title", "Opening hours") + T(320, 262, "Content", { fs: 12, fw: 700 }) + R(320, 270, 360, 100, "#fff", { s: LINE, rx: 7 }) +
    ["Monday to Friday 8am to 6pm", "Saturday 9am to 1pm", "Closed Sundays and public holidays"].map((t, i) => T(330, 292 + i * 22, t)).join("") +
    btn(320, 388, 140, "Save and index") +
    navMark("Knowledge") + badge(2, 560, 68, 586, 68) + badge(3, 276, 222, 316, 222) + badge(4, 276, 318, 316, 318) + badge(5, 490, 404, 464, 404),
    "Knowledge page with the Add document form"),

  agent: svg("agent", 720, 450,
    browser(720, 450, D + "/agent") + sidebar(450, "AI agent") +
    title("AI agent", "One agent answers on every channel.") +
    field(176, 114, 250, "Agent name", "Mia") + field(450, 114, 250, "Voice for phone calls", "Savannah, friendly, bright") +
    field(176, 182, 524, "Greeting", `Hi, you've reached ${B}, this is Mia. How can I help?`) +
    field(176, 250, 524, "Instructions", "Friendly and brief. Offer a booking when it fits.") +
    field(176, 318, 250, "Transfer calls to (optional)", esc(SAMPLE.transfer)) + btn(176, 390, 130, "Save changes") +
    navMark("AI agent") + badge(2, 408, 138) + badge(3, 684, 138) + badge(4, 684, 206) + badge(5, 408, 342) + badge(6, 340, 406, 310, 406),
    "AI agent settings page"),

  test: svg("test", 720, 440,
    browser(720, 440, D + "/playground") + sidebar(440, "Test your AI") +
    title("Test your AI", "Chat with your agent as a customer would.") + R(176, 108, 526, 316, "#fff", { s: LINE, rx: 12 }) +
    R(470, 126, 212, 34, INK, { rx: 14 }) + T(576, 148, "Are you open Saturday?", { c: "#fff", a: "middle" }) +
    R(196, 176, 320, 54, PAPER, { rx: 14 }) + T(212, 198, "Yes, Saturday 9am to 1pm.") + T(212, 218, "Would you like to book a time?") +
    R(512, 246, 170, 34, INK, { rx: 14 }) + T(597, 268, "Yes, 10am please", { c: "#fff", a: "middle" }) +
    R(196, 374, 416, 34, "#fff", { s: LINE, rx: 8 }) + T(208, 396, "Type as a customer…", { c: MUT }) + btn(622, 375, 60, "Send") +
    navMark("Test your AI") + badge(2, 594, 391) + badge(3, 546, 203, 520, 203),
    "Test your AI chat screen"),

  dial: (() => {
    const phone = (x: number, inner: string, bg = "#fff") =>
      R(x, 10, 250, 540, INK, { rx: 36 }) + R(x + 10, 20, 230, 520, bg, { rx: 28 }) + R(x + 95, 28, 60, 8, INK, { rx: 4 }) + inner;
    const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"].map((d, i) => {
      const cx = 185 + ((i % 3) - 1) * 70, cy = 190 + Math.floor(i / 3) * 60;
      return `<circle cx="${cx}" cy="${cy}" r="24" fill="#f1eeea"/>` + T(cx, cy + 7, d, { fs: 20, fw: 600, a: "middle" });
    }).join("");
    const call = `<circle cx="185" cy="460" r="30" fill="#1fa855"/><path d="M176 449c-3 0-5 3-4 6 2 8 8 14 16 16 3 1 6-1 6-4l-1-3-6-2-2 3c-4-2-6-4-8-8l3-2-2-6z" fill="#fff"/>`;
    return svg("dial", 660, 560,
      phone(60, T(185, 92, esc("**61*" + SAMPLE.auraNumber), { fs: 20, fw: 700, a: "middle" }) + T(185, 120, "*20#", { fs: 20, fw: 700, a: "middle" }) + keys + call) +
      phone(360, R(385, 200, 200, 150, "#fff", { rx: 16, s: LINE }) + T(485, 236, "Call forwarding", { fs: 16, fw: 800, a: "middle" }) +
        T(485, 258, "activated", { fs: 16, fw: 800, a: "middle" }) + T(485, 284, "When not answered", { c: MUT, a: "middle" }) +
        T(485, 330, "OK", { fs: 16, fw: 700, c: "#1f6fe0", a: "middle" }), "#e9e6e2") +
      hl(76, 64, 218, 68) + badge(1, 30, 98, 72, 98) + badge(2, 30, 460, 150, 460) + badge(3, 636, 275, 590, 275),
      "Phone keypad with the forwarding code typed, and the confirmation message");
  })(),

  code: (() => {
    const lines: [string, string][] = [["41", "  <footer>"], ["42", "    <p>© " + SAMPLE.business + "</p>"], ["43", "  </footer>"], ["44", "  " + SAMPLE.snippet], ["45", "</body>"], ["46", "</html>"]];
    return svg("code", 720, 330,
      browser(720, 330, "Your website › Edit code") + R(1, 31, 718, 298, "#1e1b24", { rx: 0 }) +
      R(612, 42, 88, 28, "#ff6a3d", { rx: 7 }) + T(656, 61, "Save", { fw: 700, a: "middle" }) +
      lines.map(([n, c], i) => {
        const y = 110 + i * 30, hot = n === "44";
        return (hot ? R(46, y - 20, 662, 30, "#ff6a3d", { rx: 4, op: 0.22 }) + R(46, y - 20, 662, 30, "none", { rx: 4, s: CO, sw: 2 }) : "") +
          T(18, y, n, { fs: 12, c: "#77707e", mono: true }) + T(56, y, esc(c), { fs: hot ? 10 : 13, c: hot ? "#fff" : "#d9d3cc", mono: true });
      }).join("") +
      badge(1, 360, 240, 360, 213) + badge(2, 580, 56, 608, 56),
      "Website code editor with the Aura line pasted above the closing body tag");
  })(),

  inbox: (() => {
    const pill = (x: number, y: number, t: string, f: string, c: string) => R(x, y, t.length * 6.4 + 16, 20, f, { rx: 10 }) + T(x + 8, y + 14, t, { fs: 11, fw: 700, c });
    return svg("inbox", 720, 460,
      browser(720, 460, D + "/inbox") + sidebar(460, "Inbox") +
      R(151, 31, 229, 428, "#fff", { rx: 0 }) + `<line x1="380" x2="380" y1="31" y2="459" stroke="${LINE}"/>` + T(168, 64, "Inbox", { fs: 18, fw: 800 }) +
      R(160, 82, 212, 72, "#fff0ea", { rx: 10, s: "#ffc9b5" }) + T(172, 104, "Sarah", { fs: 14, fw: 700 }) + pill(220, 91, "Phone", "#ffe0d3", "#b3401c") +
      T(172, 124, "Booking Saturday 10am", { fs: 12, c: MUT }) + pill(172, 130, "AI handling", "#e5f6ec", "#1d7a46") +
      R(160, 162, 212, 72, "#fff", { rx: 10 }) + T(172, 184, "Website visitor", { fs: 14, fw: 700 }) + T(172, 204, "Do you have parking?", { fs: 12, c: MUT }) + pill(172, 210, "AI handling", "#e5f6ec", "#1d7a46") +
      R(160, 242, 212, 72, "#fff", { rx: 10 }) + T(172, 264, "+61 400 222 333", { fs: 14, fw: 700 }) + T(172, 284, "Callback about a quote", { fs: 12, c: MUT }) + pill(172, 290, "Needs a human", "#fdf1d8", "#8a5a00") +
      T(400, 64, "Sarah · +61 400 000 001", { fs: 15, fw: 800 }) +
      R(400, 82, 300, 70, "#fff", { s: LINE, rx: 10 }) + T(414, 104, "Call summary", { fs: 12, fw: 700 }) + T(414, 124, "Wants a booking Saturday 10am.", { fs: 12 }) + T(414, 142, "Confirm with Sarah by text.", { fs: 12 }) +
      R(400, 170, 270, 30, "#fff", { rx: 12, s: LINE }) + T(412, 190, `Hi, this is Mia at ${B}.`, { fs: 12 }) +
      R(470, 210, 230, 30, INK, { rx: 12 }) + T(482, 230, "Are you open Saturday at 10am?", { fs: 12, c: "#fff" }) +
      R(400, 250, 250, 30, "#fff", { rx: 12, s: LINE }) + T(412, 270, "Yes. I've noted 10am Saturday.", { fs: 12 }) +
      R(400, 404, 232, 34, "#fff", { s: LINE, rx: 8 }) + T(412, 426, "Type a reply to take over…", { c: MUT }) + btn(640, 405, 60, "Send") +
      badge(1, 352, 104) + badge(2, 684, 100) + badge(3, 612, 421),
      "Inbox showing the missed call handled by the AI with its summary");
  })(),
};
