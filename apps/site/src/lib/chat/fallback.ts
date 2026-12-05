/**
 * Offline fallback replies.
 *
 * Used only when the Aura API can't be reached (for example the site is
 * deployed before the API, or the API is down), so the demo never looks
 * broken. Normal replies come from the platform's AI agent.
 */

const OPEN_SLOTS = ["Thursday 10:30am", "Thursday 4:00pm", "Friday 2:15pm"];

export function fallbackReply(input: string): { text: string; handover: boolean } {
  const q = input.toLowerCase();
  const say = (text: string, handover = false) => ({ text, handover });
  if (/(human|person|someone|staff|agent|real|complain)/.test(q))
    return say("Of course, I'm passing you to our front desk with a summary of our chat.", true);
  if (/(hour|open|close|time)/.test(q))
    return say("We're open Monday to Friday 8am to 6pm, and Saturday 9am to 1pm. Would you like me to find you an appointment?");
  if (/(book|appointment|check|visit|schedule)/.test(q))
    return say(`I have ${OPEN_SLOTS.join(", ")} available. Which suits you?`);
  if (/(price|cost|much|fee)/.test(q))
    return say("A check-up and clean is $195, and we can claim private health cover on the spot.");
  if (/(where|address|park|location)/.test(q))
    return say("We're on Harbour Street in Sydney, with free 2-hour parking in the Harbour Street car park.");
  if (/(hi|hello|hey)/.test(q)) return say("Hi! How can I help you today?");
  return say("I can help with bookings, opening hours, prices and directions. For anything else, I can pass you to the team.");
}
