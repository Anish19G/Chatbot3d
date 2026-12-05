/**
 * Seeds a demo tenant with sample data so the dashboard has something to
 * show. All people, numbers and conversations are fictional.
 *
 *   npm run db:seed        (wipes ALL data first; never run in production)
 *
 * Login: demo@aura.dev / demo-password
 */
import pg from "pg";
import bcrypt from "bcryptjs";
import { drizzle } from "drizzle-orm/node-postgres";
import * as s from "./schema.js";
import { chunkText } from "../knowledge/chunk.js";
import { hashEmbedding } from "../ai/simulated.provider.js";

if (process.env.NODE_ENV === "production") throw new Error("Refusing to seed a production database");

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? "postgres://omni:omni@localhost:5432/omni" });
const db = drizzle(pool, { schema: s });

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000);

try {
  await db.execute(s.ALL_TABLES_SQL);

  const [org] = await db.insert(s.organizations).values({ name: "AI Chatbot", slug: "ai-chatbot" }).returning();
  const [user] = await db
    .insert(s.users)
    .values({ email: "demo@aura.dev", name: "Anish Gurung", passwordHash: await bcrypt.hash("demo-password", 10) })
    .returning();
  const [sam] = await db
    .insert(s.users)
    .values({ email: "sam@aura.dev", name: "Sam Lee", passwordHash: await bcrypt.hash("demo-password", 10) })
    .returning();
  await db.insert(s.memberships).values([
    { userId: user.id, orgId: org.id, role: "owner" },
    { userId: sam.id, orgId: org.id, role: "agent" },
  ]);

  const [agent] = await db
    .insert(s.agents)
    .values({
      orgId: org.id,
      name: "Ava",
      isDefault: true,
      greeting: "Hi, thanks for contacting AI Chatbot. How can I help you today?",
      instructions:
        "You are a helpful AI chatbot assistant. Help visitors with the available services, common questions, and bookings. Be warm, clear, and professional.",
      handoverRules: "Hand over for dental pain or swelling, billing disputes, or anything about a specific patient's treatment.",
      transferPhone: "+61290000000",
      businessHours: {
        mon: ["08:00", "18:00"], tue: ["08:00", "18:00"], wed: ["08:00", "18:00"],
        thu: ["08:00", "18:00"], fri: ["08:00", "18:00"], sat: ["09:00", "13:00"], sun: null,
      },
    })
    .returning();

  const ch = await db
    .insert(s.channels)
    .values([
      { orgId: org.id, agentId: agent.id, type: "webchat", name: "Website chat", address: "wc_demo_harbourview", provider: "internal" },
      { orgId: org.id, agentId: agent.id, type: "phone", name: "Main line", address: "+61290001111", provider: "vapi", externalId: "demo-vapi-pn" },
      { orgId: org.id, agentId: agent.id, type: "sms", name: "Reminders SMS", address: "+61480001111", provider: "twilio" },
      { orgId: org.id, agentId: agent.id, type: "whatsapp", name: "WhatsApp", address: "+61480002222", provider: "twilio" },
    ])
    .returning();
  const byType = Object.fromEntries(ch.map((c) => [c.type, c]));

  const faq = `Opening hours: Monday to Friday 8am to 6pm, Saturday 9am to 1pm, closed Sundays and public holidays.

Prices: a check-up and clean is $195. Children's check-ups (under 12) are $120. In-chair teeth whitening is $650. Fillings start from $180.

Health funds: we accept all major private health funds and claim on the spot with HICAPS. Eligible children are bulk-billed under the Child Dental Benefits Schedule.

Parking: free two-hour parking in the Harbour Street car park, entry on George Street.

Cancellations: please give 24 hours' notice to cancel or move an appointment, or a $50 fee applies.

Emergencies: we keep same-day emergency appointments at 8am and 1pm on weekdays.`;
  const [doc] = await db
    .insert(s.knowledgeDocuments)
    .values({ orgId: org.id, title: "Clinic FAQ", content: faq, status: "ready" })
    .returning();
  const pieces = chunkText(faq).map((c) => `Clinic FAQ\n${c}`);
  await db.insert(s.knowledgeChunks).values(
    pieces.map((content, position) => ({ orgId: org.id, documentId: doc.id, position, content, embedding: hashEmbedding(content) })),
  );
  await db.update(s.knowledgeDocuments).set({ chunkCount: pieces.length });

  const people = await db
    .insert(s.contacts)
    .values([
      { orgId: org.id, name: "Priya Sharma", phone: "+61412000101", email: "priya@example.com" },
      { orgId: org.id, name: "Tom Nguyen", phone: "+61412000102" },
      { orgId: org.id, name: "Grace Kim", phone: "+61412000103" },
      { orgId: org.id, name: null, webchatVisitorId: "8b0f4c3e-1c1d-4d4a-9a55-0d6f7c1b2a01" },
      { orgId: org.id, name: "Daniel Roberts", phone: "+61412000105" },
    ])
    .returning();
  const [priya, tom, grace, visitor, daniel] = people;

  type Line = [author: "contact" | "ai" | "human" | "system", body: string, minutesAgo: number];
  async function convo(
    contact: s.Contact,
    channel: s.Channel,
    status: s.Conversation["status"],
    lines: Line[],
    extra: Partial<typeof s.conversations.$inferInsert> = {},
  ) {
    const [c] = await db
      .insert(s.conversations)
      .values({
        orgId: org.id, contactId: contact.id, channelId: channel.id, agentId: agent.id, status,
        lastMessageAt: ago(lines[lines.length - 1][2]), createdAt: ago(lines[0][2]), ...extra,
      })
      .returning();
    await db.insert(s.messages).values(
      lines.map(([author, body, m]) => ({
        orgId: org.id, conversationId: c.id, author, body,
        direction: (author === "contact" ? "inbound" : "outbound") as "inbound" | "outbound",
        status: (author === "contact" ? "received" : "delivered") as "received" | "delivered",
        authorUserId: author === "human" ? sam.id : null,
        createdAt: ago(m),
      })),
    );
    return c;
  }

  const c1 = await convo(priya, byType.whatsapp, "ai_active", [
    ["contact", "Hi! Do you have anything free this week for a check-up?", 42],
    ["ai", "Hi Priya! Yes, I can see Thursday at 10:30am or Friday at 2:15pm. Would either of those work for you?", 42],
    ["contact", "Thursday 10:30 is perfect", 40],
    ["ai", "Lovely, I've sent a request for Thursday at 10:30am to the team. You'll get a confirmation text shortly. 😊", 40],
  ], { summary: "Priya asked for a check-up this week; booking request sent for Thursday 10:30am." });
  await db.insert(s.actionItems).values({
    orgId: org.id, conversationId: c1.id, contactId: priya.id, type: "booking_request", createdAt: ago(40),
    payload: { name: "Priya Sharma", phone: "+61412000101", preferred_time: "Thursday 10:30am", service: "Check-up and clean", notes: null },
  });

  const c2 = await convo(tom, byType.sms, "handover", [
    ["contact", "I was charged twice for my appointment last week. Can someone fix this?", 18],
    ["ai", "I'm sorry about that, Tom. I'm passing this to our team now so they can look into the charge for you.", 18],
    ["system", "Waiting for a team member.", 18],
  ], { handoverReason: "Possible double charge for last week's appointment", summary: "Tom reports being charged twice for last week's appointment. Needs billing to check." });
  await db.insert(s.actionItems).values({
    orgId: org.id, conversationId: c2.id, contactId: tom.id, type: "handover", createdAt: ago(18),
    payload: { reason: "Possible double charge for last week's appointment", urgency: "normal" },
  });

  await convo(visitor, byType.webchat, "ai_active", [
    ["contact", "Do you take Bupa?", 7],
    ["ai", "Yes, we accept all major private health funds, including Bupa, and can claim on the spot with HICAPS.", 7],
    ["contact", "And is there parking?", 6],
    ["ai", "There is! Free two-hour parking in the Harbour Street car park, with entry on George Street.", 6],
  ]);

  await convo(daniel, byType.webchat, "human_active", [
    ["contact", "My son chipped his tooth at soccer, it's bleeding a bit", 25],
    ["ai", "I'm sorry to hear that. I'm getting a team member to help you right away.", 25],
    ["system", "A team member joined the conversation.", 23],
    ["human", "Hi Daniel, Sam here. We can see him at 1pm today. Keep the area clean and bring the tooth piece if you have it.", 23],
    ["contact", "Thank you so much, we'll be there", 21],
  ], { assignedUserId: sam.id, handoverReason: "Child with chipped, bleeding tooth" });

  const c5 = await convo(grace, byType.phone, "closed", [
    ["ai", "Hi, thanks for contacting AI Chatbot. How can I help you today?", 130],
    ["contact", "Hi Ava, how much is teeth whitening?", 129],
    ["ai", "In-chair whitening is six hundred and fifty dollars, and it takes about ninety minutes. Would you like me to request a booking?", 129],
    ["contact", "Not yet, I'll think about it. Thanks!", 128],
    ["ai", "No worries at all, Grace. Have a lovely day!", 128],
  ], { summary: "Grace asked about whitening price ($650); not ready to book yet.", closedAt: ago(128) });
  await db.insert(s.calls).values({
    orgId: org.id, conversationId: c5.id, channelId: byType.phone.id, vapiCallId: "demo-call-1", direction: "inbound",
    fromNumber: grace.phone, toNumber: byType.phone.address, status: "ended", endedReason: "customer-ended-call",
    startedAt: ago(130), endedAt: ago(128), durationSeconds: 118, costUsd: "0.2100",
    summary: "Grace asked about whitening price ($650); not ready to book yet.", createdAt: ago(130),
  });

  const c6 = await convo(tom, byType.phone, "closed", [
    ["ai", "Hi Tom, this is the AI Chatbot. Is now a good time for a quick chat?", 1440],
    ["contact", "Yeah sure", 1440],
    ["ai", "Just a reminder about your appointment tomorrow at 9am. Will you still be able to make it?", 1439],
    ["contact", "Yes I'll be there", 1439],
  ], { summary: "Reminder call: Tom confirmed tomorrow's 9am appointment.", closedAt: ago(1438) });
  await db.insert(s.calls).values({
    orgId: org.id, conversationId: c6.id, channelId: byType.phone.id, vapiCallId: "demo-call-2", direction: "outbound",
    fromNumber: byType.phone.address, toNumber: tom.phone, purpose: "Appointment reminder", status: "ended",
    endedReason: "assistant-ended-call", startedAt: ago(1440), endedAt: ago(1438), durationSeconds: 64, costUsd: "0.1200",
    summary: "Reminder call: Tom confirmed tomorrow's 9am appointment.", createdAt: ago(1440),
  });

  // A few weeks of older closed conversations, for the analytics chart.
  const types = [byType.webchat, byType.sms, byType.whatsapp, byType.phone];
  for (let d = 2; d <= 28; d++) {
    const n = 1 + ((d * 7) % 5);
    for (let i = 0; i < n; i++) {
      const who = people[(d + i) % people.length];
      const channel = types[(d + i) % types.length];
      if (channel.type !== "webchat" && !who.phone) continue;
      const m = d * 1440 + i * 37;
      await convo(who, channel, "closed", [
        ["contact", "What time do you open on Saturday?", m],
        ["ai", "On Saturdays we're open from 9am to 1pm.", m],
      ], { closedAt: ago(m - 2), handoverReason: i === 2 ? "Billing question" : null });
    }
  }

  console.log("✓ Seeded demo data. Log in with demo@aura.dev / demo-password");
} finally {
  await pool.end();
}
