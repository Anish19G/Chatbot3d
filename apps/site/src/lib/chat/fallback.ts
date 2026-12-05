/**
 * Offline fallback replies.
 *
 * Used only when the Aura API can't be reached (for example the site is
 * deployed before the API, or the API is down), so the demo never looks
 * broken. Normal replies come from the platform's AI agent.
 */

export function fallbackReply(input: string): { text: string; handover: boolean } {
  const q = input.toLowerCase();
  const say = (text: string, handover = false) => ({ text, handover });
  if (/(human|person|someone|staff|team|demo|call me|contact)/.test(q))
    return say("Of course. I'm passing you to the Aura team with a summary of our chat, and they'll get back to you.", true);
  if (/(connect|integrat|set ?up|start|install|how do i)/.test(q))
    return say("It takes about 20 minutes: we give you an Aura number and dashboard, you add your business info, forward missed calls with one code on your phone, and paste one line on your website for chat. The Setup guide page shows every step.");
  if (/(missed|forward|call)/.test(q))
    return say("You keep your own number. Your phone rings first, and only calls you miss are forwarded to your Aura number, where the AI answers, helps the caller and sends you a summary.");
  if (/(price|cost|much|fee|plan|trial)/.test(q))
    return say("You can start free from this website. For plan prices, the Aura team can give you a quote. Would you like a callback?");
  if (/(what|aura|do|does)/.test(q))
    return say("Aura is an AI assistant for your business. It answers your phone calls, text messages, WhatsApp and website chat 24/7, takes booking requests, and hands over to your team when needed.");
  if (/(hi|hello|hey)/.test(q)) return say("Hi! What kind of business do you run?");
  return say("I can explain what Aura does, how to connect your business, and how missed calls are handled. For anything else, I can pass you to the Aura team.");
}
