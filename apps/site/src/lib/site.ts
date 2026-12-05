/**
 * All website copy lives here, so text can be changed without touching
 * layout or 3D code. Rename the product by editing `brand`.
 */

export const brand = {
  name: "Aura",
  tagline: "AI customer service for calls and messages",
};

export const nav = [
  { label: "Features", href: "#features" },
  { label: "How it works", href: "#how" },
  { label: "Live demo", href: "#demo" },
  { label: "Contact", href: "#contact" },
];

/** Channels shown as orbiting nodes in the 3D scene and on the page. */
export const channels = [
  { id: "calls", label: "Voice calls", color: "#ff6a3d" },
  { id: "sms", label: "SMS", color: "#4d8dff" },
  { id: "chat", label: "Web chat", color: "#f2c14e" },
  { id: "whatsapp", label: "WhatsApp", color: "#3ccf7a" },
] as const;

export const features = [
  {
    title: "Answers inbound calls",
    body: "Picks up on the first ring with a natural voice, understands what the caller needs and resolves common requests: bookings, order status, opening hours, FAQs.",
    channel: "calls",
  },
  {
    title: "Makes outbound calls",
    body: "Runs reminder, follow-up and confirmation calls from a list or a trigger, then logs every outcome back to your system.",
    channel: "calls",
  },
  {
    title: "Replies to every message",
    body: "One brain across SMS, WhatsApp and web chat. A customer can text today and call tomorrow, and the agent remembers them.",
    channel: "sms",
  },
  {
    title: "Knows when to hand over",
    body: "Detects frustration, urgent issues or anything outside its rules and transfers to a person with a written summary of the conversation so far.",
    channel: "chat",
  },
  {
    title: "Learns your business",
    body: "Answers from your own policies, price lists and FAQ documents. Update a document and the answers update with it.",
    channel: "whatsapp",
  },
  {
    title: "Shows you everything",
    body: "Every call and chat is transcribed, tagged by topic and searchable, so you can see what customers ask about most.",
    channel: "sms",
  },
] as const;

export const steps = [
  {
    title: "We set you up",
    body: "We give you an Aura number and your dashboard. You keep your own business number.",
  },
  {
    title: "Teach",
    body: "Add your hours, services, prices and FAQs. Choose the voice, greeting and when to hand over.",
  },
  {
    title: "Go live",
    body: "Forward missed calls to Aura with one code on your phone, and paste one line for website chat.",
  },
  {
    title: "Review",
    body: "Read transcripts and summaries, spot trends, and refine answers in minutes.",
  },
];

export const heroPoints = [
  { label: "Always on", value: "24 / 7" },
  { label: "Channels", value: "Calls · SMS · WhatsApp · Chat" },
  { label: "Escalation", value: "Human handover" },
];
