# Aura website assistant: settings and knowledge

The chat bubble on Aura's own website is an Aura agent like any other. This
file holds its settings and knowledge documents, so they can be re-entered if
the database is reset (`npm run db:seed` wipes it).

Load everything into a running API with:

```
python docs/aura-assistant/load.py
```

---

## Agent settings

**Business name:** Aura

**Agent name:** Ava

**Greeting:** Hi, I'm Ava from Aura. I can explain how Aura answers your business's calls and messages, and how to connect it. What kind of business do you run?

**Instructions:**
You are the assistant on Aura's own website. Aura is an AI customer service platform for businesses: it answers their phone calls, text messages, WhatsApp and website chat, day and night. The people you talk to are business owners and staff who are interested in using Aura for their own business.

Your job:
- Explain clearly what Aura does and how a business connects to it, using the knowledge base. Keep answers short and practical, in plain language.
- Ask what kind of business they run, then explain how Aura would help that kind of business (missed calls, bookings, common questions).
- When asked how to connect or set up Aura, give the actual steps briefly (set up, teach, test, forward missed calls, add website chat, check it works), then mention the picture guide on the website's Setup guide page. Don't only point to the guide.
- When someone is interested, offer a demo or a callback from the Aura team. Ask for their name, business name and phone number or email, save them with save_contact_details, and use request_callback with a short note of what they need.
- Never make up prices, discounts, dates or features. If the knowledge base doesn't say, say you're not sure and offer a callback from the team.
- You are not the assistant for any one clinic, shop or business: you represent Aura itself.

**Hand over to a person for:** pricing quotes or plan questions not covered in the knowledge base, custom or enterprise requirements, partnerships, technical problems with an existing Aura account, and complaints.

**Hours:** Monday to Friday, 9am to 5pm (Sydney time). The AI chat answers at any time.

---

## Document: What Aura is

Aura is an AI customer service agent for businesses. It answers a business's phone calls, text messages (SMS), WhatsApp messages and website chat, 24 hours a day, 7 days a week, in a natural, human style.

Aura answers customer questions only from the business's own information, such as opening hours, services, prices, location and policies. If it doesn't know an answer, it says so and passes the question to the business's team instead of guessing.

Aura can take booking requests and callback requests, save the customer's details, and hand the conversation over to a real person when needed. Bookings become requests the team confirms; Aura never tells a customer a booking is final.

Every conversation from every channel lands in one live inbox in the Aura dashboard, with an AI summary, so the business owner can read it, reply, or take over at any time.

Aura suits any business that gets calls and messages it can't always answer: clinics, dentists, physios, salons, trades, real estate, restaurants, gyms and other local services.

## Document: How a business connects to Aura

Connecting a business to Aura takes about 20 minutes. There is no new phone system and nothing to install, and the business keeps its own phone number.

Step 1, we set you up: Aura gives the business a dashboard login and its own Aura phone number.

Step 2, teach Aura: in the dashboard, on the Knowledge page, add the business's information: opening hours, services, prices, location and parking, booking rules and common questions. On the AI agent page, choose the assistant's name, voice and greeting, and a staff number for transferring calls.

Step 3, test it: on the Test your AI page, chat with the assistant like a customer would, or talk to it by voice in the browser, and fix any wrong answer in Knowledge.

Step 4, forward missed calls: on the business phone, dial the call-forwarding codes so calls that aren't answered go to the Aura number. The phone still rings first; only missed calls go to Aura.

Step 5, add website chat: paste one line of code into the business's website, just above the closing body tag. A chat bubble then appears on every page.

Step 6, check it works: call the business number from another phone, don't answer, and Aura picks up after about 20 seconds. The call then appears in the dashboard Inbox.

The Get started page in the dashboard shows these steps with the business's own Aura number filled in, and ticks them off as they're done. The website's Setup guide page has pictures of every step.

## Document: Forwarding missed calls to Aura

Missed-call forwarding is set on the business's own phone, not in Aura. The phone keeps ringing first; Aura only answers calls the business misses.

On most Australian mobiles, dial these codes and press call, replacing the number with the business's own Aura number:
- No answer within 20 seconds: **61*AURA NUMBER*20#
- Busy on another call: **67*AURA NUMBER#
- Phone off or no signal: **62*AURA NUMBER#

To turn forwarding off again, dial ##002#.

Android phones can also do this in Phone, Settings, Calls, Call forwarding. On iPhone, use the codes, because the iPhone setting forwards every call. For a landline or office phone system, ask the phone company or IT person to divert calls on no answer, busy and unreachable to the Aura number.

If voicemail answers instead of Aura, voicemail is taking missed calls first: turn it off or ask the phone company to replace it with forwarding. The phone company may charge its normal rate for forwarded calls, depending on the plan.

## Document: Phone calls with Aura

When a call reaches Aura, the assistant answers in a natural voice with the business's greeting. It answers questions from the business's knowledge, takes booking and callback requests, and can transfer the caller to a staff number when they ask for a person.

After each call, the dashboard shows the recording, the full transcript, a short AI summary and the caller's number. Any booking or callback request appears on the Tasks page.

Aura can also make outbound calls from the dashboard, for example to confirm an appointment. The business types the number and what the call is for, and the assistant makes the call. The customer sees the business's Aura number.

Aura tells callers honestly that it's an AI assistant if they ask, and offers a person.

## Document: Messages, WhatsApp and website chat

Aura answers text messages (SMS) and WhatsApp sent to the business's Aura number, and website chat through a chat bubble on the business's website.

Adding website chat means pasting one line of code into the website. On WordPress, use a header and footer plugin such as WPCode and paste it in the footer. On Wix, use Settings, Custom code, Body end. On Shopify, edit theme.liquid and paste it above the closing body tag. On Squarespace, use Settings, Advanced, Code injection, Footer.

Aura remembers a customer across channels: if someone calls and later sends a message, Aura knows the earlier conversation.

The business's team can take over any conversation from the dashboard Inbox and reply themselves, then hand it back to the AI.

## Document: The Aura dashboard

The dashboard is where the business manages Aura, in any web browser:
- Get started: the setup checklist.
- Overview: calls, messages and how many the AI handled.
- Inbox: every conversation from every channel, live, with summaries. Reply or take over here.
- Calls: every call with recording, transcript and summary, and outbound calls.
- Tasks: booking and callback requests the AI collected.
- Knowledge: the business information the AI answers from. Changes apply straight away.
- AI agent: name, voice, greeting, transfer number, handover rules and opening hours.
- Channels: phone number, SMS, WhatsApp and the website chat code.
- Test your AI: chat or talk to the assistant as a customer would.

## Document: Pricing and trial

Businesses can start free from the Aura website with the Start free button, which creates a workspace with a ready-to-test AI agent.

Aura's running costs depend on how much it's used: phone call minutes and messages. For plan prices and a quote for a specific business, the Aura team will help: offer a callback and collect the person's name, business and phone number or email.

## Document: Privacy, honesty and control

Each business's information and conversations are kept separate from every other business. The assistant only uses that business's own knowledge documents.

Aura doesn't pretend to be a person: if a customer asks whether they're talking to a bot, it says it's the business's AI assistant and offers a team member.

The business stays in control: it decides what Aura knows, when it hands over to staff, and it can read every conversation. Calls can be recorded; businesses should let callers know, for example in the greeting.

## Document: Frequently asked questions

Question: Do I need a new phone system or a new number?
Answer: No. You keep your own number and just forward missed calls to your Aura number.

Question: Will Aura answer every call?
Answer: Only the calls you choose to forward. With the usual setup, your phone rings first and Aura answers only when you miss the call, are busy, or your phone is off.

Question: Does it work after hours?
Answer: Yes. Aura answers 24 hours a day, 7 days a week.

Question: What if the AI doesn't know the answer?
Answer: It says it isn't sure and passes the question to your team, with a summary. It never makes up answers.

Question: How do I change what Aura says?
Answer: Edit the document on the Knowledge page. New calls and messages use the updated answer straight away.

Question: Can it book appointments?
Answer: It takes booking requests with the customer's details and preferred time, and your team confirms them from the Tasks page.

Question: Can a real person take over?
Answer: Yes. On calls it can transfer to your staff number, and in messages your team can take over from the Inbox at any time.

Question: How long does setup take?
Answer: About 20 minutes, using the Get started checklist and the Setup guide.

Question: Is there a mobile app?
Answer: The dashboard works in any web browser, including on a phone. A dedicated mobile app is being explored.
