/**
 * End-to-end tests: boots the real Nest app against a real PostgreSQL test
 * database, with the simulated AI, Twilio and Vapi providers.
 *
 * Run: DATABASE_URL=postgres://.../omni_test npm test
 */
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import pg from "pg";
import type { INestApplication } from "@nestjs/common";

process.env.NODE_ENV = "test";
process.env.DATABASE_URL ??= "postgres://omni:omni@localhost:5432/omni_test";
process.env.VAPI_WEBHOOK_SECRET = "test-vapi-secret";
delete process.env.OPENAI_API_KEY;
delete process.env.ANTHROPIC_API_KEY;
delete process.env.TWILIO_ACCOUNT_SID;
delete process.env.VAPI_API_KEY;

const { createApp } = await import("../src/main.js");

let app: INestApplication;
let http: ReturnType<typeof request>;
let token: string;
let otherToken: string;
const auth = () => ({ Authorization: `Bearer ${token}` });

const SMS_NUMBER = "+61200000001";
const WA_NUMBER = "+61200000002";
const VOICE_NUMBER = "+61200000003";
const CUSTOMER = "+61412345678";

async function resetDb() {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  await pool.query(`TRUNCATE usage_records, webhook_events, action_items, knowledge_chunks, knowledge_documents,
    calls, messages, conversations, contacts, channels, agents, memberships, users, organizations CASCADE`);
  await pool.end();
}

before(async () => {
  await resetDb();
  app = await createApp();
  await app.init();
  http = request(app.getHttpServer());
});

after(async () => {
  await app?.close();
});

describe("auth and tenancy", () => {
  it("registers a business with a starter agent and web chat channel", async () => {
    const res = await http
      .post("/api/auth/register")
      .send({ orgName: "AI Chatbot", name: "Anish", email: "anish@example.com", password: "supersecret1" })
      .expect(201);
    token = res.body.accessToken;
    assert.ok(token);

    const channels = await http.get("/api/channels").set(auth()).expect(200);
    assert.equal(channels.body.length, 1);
    assert.equal(channels.body[0].type, "webchat");
    assert.match(channels.body[0].setup.embedSnippet, /widget\.js/);
  });

  it("rejects bad credentials and missing tokens", async () => {
    await http.post("/api/auth/login").send({ email: "anish@example.com", password: "wrong" }).expect(401);
    await http.get("/api/conversations").expect(401);
    const ok = await http.post("/api/auth/login").send({ email: "anish@example.com", password: "supersecret1" }).expect(200);
    assert.ok(ok.body.accessToken);
  });

  it("isolates tenants from each other", async () => {
    const res = await http
      .post("/api/auth/register")
      .send({ orgName: "Other Co", name: "Eve", email: "eve@example.com", password: "supersecret1" })
      .expect(201);
    otherToken = res.body.accessToken;
    const mine = await http.get("/api/agents").set(auth()).expect(200);
    await http.get(`/api/agents/${mine.body[0].id}`).set({ Authorization: `Bearer ${otherToken}` }).expect(404);
  });
});

describe("knowledge base (pgvector)", () => {
  it("indexes a document and finds relevant passages", async () => {
    const doc = await http
      .post("/api/knowledge")
      .set(auth())
      .send({
        title: "Clinic FAQ",
        content:
          "Opening hours: we are open Monday to Friday 8am to 6pm and Saturday 9am to 1pm.\n\n" +
          "Prices: a check-up and clean costs $195. Teeth whitening costs $650.\n\n" +
          "Parking: free two-hour parking is available in the Harbour Street car park.",
      })
      .expect(201);
    assert.equal(doc.body.status, "ready");
    assert.ok(doc.body.chunkCount >= 1);

    const hits = await http.post("/api/knowledge/search").set(auth()).send({ query: "Where can I park?" }).expect(201);
    assert.ok(hits.body.length >= 1);
    assert.match(hits.body[0].content, /parking/i);

    const other = await http
      .post("/api/knowledge/search")
      .set({ Authorization: `Bearer ${otherToken}` })
      .send({ query: "parking" })
      .expect(201);
    assert.equal(other.body.length, 0, "another tenant must not see this knowledge");
  });
});

describe("web chat", () => {
  let key: string;
  let visitorId: string;
  let conversationId: string;

  it("starts a session and answers from the knowledge base", async () => {
    const channels = await http.get("/api/channels").set(auth()).expect(200);
    key = channels.body[0].address;
    const s = await http.post(`/public/webchat/${key}/sessions`).send({}).expect(201);
    visitorId = s.body.visitorId;
    assert.equal(s.body.agentName, "Ava");

    const r = await http.post(`/public/webchat/${key}/messages`).send({ visitorId, text: "How much is a check-up?" }).expect(201);
    assert.match(r.body.reply.body, /\$195/);
  });

  it("hands over to a human and keeps the AI silent afterwards", async () => {
    const r = await http
      .post(`/public/webchat/${key}/messages`)
      .send({ visitorId, text: "I want to talk to a real person please" })
      .expect(201);
    assert.equal(r.body.conversationStatus, "handover");

    const list = await http.get("/api/conversations?status=handover").set(auth()).expect(200);
    assert.equal(list.body.length, 1);
    conversationId = list.body[0].id;

    const quiet = await http.post(`/public/webchat/${key}/messages`).send({ visitorId, text: "Hello?" }).expect(201);
    assert.equal(quiet.body.reply, null, "AI must not reply while waiting for a human");
  });

  it("delivers a team member's reply to the widget", async () => {
    const since = new Date().toISOString();
    await http.post(`/api/conversations/${conversationId}/messages`).set(auth()).send({ body: "Hi, Sam here. How can I help?" }).expect(201);
    const poll = await http.get(`/public/webchat/${key}/messages`).query({ visitorId, after: since }).expect(200);
    assert.ok(poll.body.messages.some((m: { body: string }) => m.body.includes("Sam here")));
    assert.equal(poll.body.conversationStatus, "human_active");

    const actions = await http.get("/api/actions?status=open").set(auth()).expect(200);
    assert.ok(actions.body.some((a: { type: string }) => a.type === "handover"));
  });
});

describe("SMS and WhatsApp (Twilio webhooks)", () => {
  before(async () => {
    await http.post("/api/channels").set(auth()).send({ type: "sms", name: "Main SMS", address: SMS_NUMBER }).expect(201);
    await http.post("/api/channels").set(auth()).send({ type: "whatsapp", name: "WhatsApp", address: WA_NUMBER }).expect(201);
  });

  it("rejects a number already used by another tenant", async () => {
    await http
      .post("/api/channels")
      .set({ Authorization: `Bearer ${otherToken}` })
      .send({ type: "sms", name: "Steal", address: SMS_NUMBER })
      .expect(409);
  });

  it("answers an inbound SMS and records a booking request", async () => {
    const res = await http
      .post("/webhooks/twilio/messages")
      .type("form")
      .send({ MessageSid: "SM_TEST_1", From: CUSTOMER, To: SMS_NUMBER, Body: "Hi I'm Priya, can I book Thursday 10am? My number is 0412 345 678" })
      .expect(200);
    assert.match(res.text, /<Response><\/Response>/);

    const convo = await waitFor(async () => {
      const list = await http.get("/api/conversations?channel=sms").set(auth());
      return list.body.find((c: { lastMessage: string }) => /booking request/i.test(c.lastMessage ?? ""));
    });
    assert.equal(convo.contact.phone, CUSTOMER);
    assert.equal(convo.contact.name, "Priya");

    const detail = await http.get(`/api/conversations/${convo.id}`).set(auth()).expect(200);
    const outbound = detail.body.messages.find((m: { author: string }) => m.author === "ai");
    assert.equal(outbound.status, "sent");
    assert.match(outbound.externalId, /^SIM/);

    const actions = await http.get("/api/actions").set(auth()).expect(200);
    assert.ok(actions.body.some((a: { type: string }) => a.type === "booking_request"));
  });

  it("ignores duplicate webhook deliveries", async () => {
    await http
      .post("/webhooks/twilio/messages")
      .type("form")
      .send({ MessageSid: "SM_TEST_1", From: CUSTOMER, To: SMS_NUMBER, Body: "Hi I'm Priya, can I book Thursday 10am? My number is 0412 345 678" })
      .expect(200);
    await sleep(300);
    const list = await http.get("/api/conversations?channel=sms").set(auth()).expect(200);
    const detail = await http.get(`/api/conversations/${list.body[0].id}`).set(auth()).expect(200);
    assert.equal(detail.body.messages.filter((m: { author: string }) => m.author === "contact").length, 1);
  });

  it("links WhatsApp to the same contact as SMS (one customer, all channels)", async () => {
    await http
      .post("/webhooks/twilio/messages")
      .type("form")
      .send({ MessageSid: "WA_TEST_1", From: `whatsapp:${CUSTOMER}`, To: `whatsapp:${WA_NUMBER}`, Body: "What are your opening hours?" })
      .expect(200);
    const convo = await waitFor(async () => {
      const list = await http.get("/api/conversations?channel=whatsapp").set(auth());
      return list.body.find((c: { lastMessage: string }) => /8am/i.test(c.lastMessage ?? ""));
    });
    assert.equal(convo.contact.phone, CUSTOMER);
    assert.equal(convo.contact.name, "Priya", "same contact record as the SMS conversation");
  });

  it("applies delivery receipts", async () => {
    const list = await http.get("/api/conversations?channel=whatsapp").set(auth()).expect(200);
    const detail = await http.get(`/api/conversations/${list.body[0].id}`).set(auth()).expect(200);
    const sent = detail.body.messages.find((m: { author: string }) => m.author === "ai");
    await http.post("/webhooks/twilio/status").type("form").send({ MessageSid: sent.externalId, MessageStatus: "delivered" }).expect(204);
    const again = await http.get(`/api/conversations/${list.body[0].id}`).set(auth()).expect(200);
    assert.equal(again.body.messages.find((m: { id: string }) => m.id === sent.id).status, "delivered");
  });
});

describe("voice (Vapi webhooks)", () => {
  const vapi = { Authorization: "Bearer test-vapi-secret" };
  const call = { id: "vapi-call-1", phoneNumberId: "vapi-pn-1", customer: { number: CUSTOMER } };

  before(async () => {
    await http
      .post("/api/channels")
      .set(auth())
      .send({ type: "phone", name: "Main line", address: VOICE_NUMBER, externalId: "vapi-pn-1" })
      .expect(201);
  });

  it("rejects requests without the shared secret", async () => {
    await http.post("/webhooks/vapi").send({ message: { type: "assistant-request", call } }).expect(403);
  });

  it("returns a human-sounding assistant with the caller's history", async () => {
    const res = await http.post("/webhooks/vapi").set(vapi).send({ message: { type: "assistant-request", call } }).expect(200);
    const a = res.body.assistant;
    assert.ok(a, JSON.stringify(res.body));
    assert.equal(a.voice.voiceId, "Elliot");
    assert.equal(a.model.provider, "openai");
    const system = a.model.messages[0].content as string;
    assert.match(system, /live phone call/);
    assert.match(system, /name: Priya/, "knows the caller from SMS");
    const toolNames = a.model.tools.map((t: { function?: { name: string } }) => t.function?.name);
    assert.ok(toolNames.includes("search_knowledge"));
    assert.equal(a.server.url, "http://localhost:4000/webhooks/vapi");
  });

  it("runs tool calls during the call", async () => {
    const res = await http
      .post("/webhooks/vapi")
      .set(vapi)
      .send({
        message: {
          type: "tool-calls",
          call,
          toolCallList: [{ id: "tc1", type: "function", function: { name: "search_knowledge", arguments: { query: "teeth whitening price" } } }],
        },
      })
      .expect(200);
    assert.equal(res.body.results[0].toolCallId, "tc1");
    assert.match(res.body.results[0].result, /650/);
  });

  it("stores the end-of-call report in the unified inbox", async () => {
    await http.post("/webhooks/vapi").set(vapi).send({ message: { type: "status-update", call, status: "in-progress" } }).expect(200);
    await http
      .post("/webhooks/vapi")
      .set(vapi)
      .send({
        message: {
          type: "end-of-call-report",
          call,
          endedReason: "customer-ended-call",
          durationSeconds: 95,
          cost: 0.21,
          analysis: { summary: "Priya asked about whitening prices." },
          artifact: {
            transcript: "AI: Hi!\nUser: How much is whitening?",
            recording: { mono: { combinedUrl: "https://example.com/rec.wav" } },
            messages: [
              { role: "bot", message: "Hi, thanks for calling!", secondsFromStart: 0 },
              { role: "user", message: "How much is whitening?", secondsFromStart: 3 },
              { role: "bot", message: "In-chair whitening is $650.", secondsFromStart: 6 },
            ],
          },
        },
      })
      .expect(200);

    const calls = await http.get("/api/calls").set(auth()).expect(200);
    const c = calls.body.find((x: { status: string }) => x.status === "ended");
    assert.equal(c.durationSeconds, 95);
    assert.equal(c.summary, "Priya asked about whitening prices.");
    assert.equal(c.recordingUrl, "https://example.com/rec.wav");

    const detail = await http.get(`/api/conversations/${c.conversationId}`).set(auth()).expect(200);
    assert.equal(detail.body.messages.length, 3);
    assert.equal(detail.body.status, "closed");
  });

  it("starts an outbound call (simulated without a Vapi key)", async () => {
    const res = await http
      .post("/api/calls/outbound")
      .set(auth())
      .send({ to: "+61498765432", name: "Tom", purpose: "Remind Tom about his appointment tomorrow at 10am" })
      .expect(201);
    assert.equal(res.body.simulated, true);
    assert.equal(res.body.direction, "outbound");
  });
});

describe("analytics", () => {
  it("summarises activity across channels", async () => {
    const res = await http.get("/api/analytics/overview").set(auth()).expect(200);
    const channels = res.body.conversations.byChannel.map((c: { channel: string }) => c.channel).sort();
    assert.deepEqual(channels, ["phone", "sms", "webchat", "whatsapp"]);
    assert.equal(res.body.voice.calls, 2);
    assert.ok(res.body.actions.bookings >= 1);
    assert.equal(res.body.conversations.daily.length, 31);
  });
});

/* helpers */
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function waitFor<T>(fn: () => Promise<T | undefined>, timeoutMs = 4000): Promise<T> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const v = await fn();
    if (v) return v;
    await sleep(100);
  }
  throw new Error("Timed out waiting for condition");
}
