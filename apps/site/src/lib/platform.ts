/**
 * Connection to the Aura platform (apps/api).
 *
 * The website's chatbot is a real Aura web chat channel: it uses the same
 * AI agent, knowledge base, booking tools and human handover as every other
 * channel, and its conversations appear in the dashboard inbox.
 *
 * Set these in apps/site/.env.local (see .env.example). The defaults match
 * the local demo created by `npm run db:seed`.
 */
export const platform = {
  /** Base URL of the Aura API. */
  apiUrl: (process.env.NEXT_PUBLIC_AURA_API_URL ?? "http://localhost:4000").replace(/\/$/, ""),
  /** Public key of the web chat channel (Dashboard > Channels > Website chat). */
  widgetKey: process.env.NEXT_PUBLIC_AURA_WIDGET_KEY ?? "wc_demo_harbourview",
  /** Where "Log in" / "Start free" send visitors. */
  dashboardUrl: (process.env.NEXT_PUBLIC_DASHBOARD_URL ?? "http://localhost:5173").replace(/\/$/, ""),
  /** Name of the demo business shown in the chat header. */
  demoBusinessName: process.env.NEXT_PUBLIC_DEMO_BUSINESS_NAME ?? "AI Chatbot",
};

export const webchatUrl = (path: string) =>
  `${platform.apiUrl}/public/webchat/${encodeURIComponent(platform.widgetKey)}${path}`;
