/**
 * Database schema (Drizzle ORM, PostgreSQL 16 + pgvector).
 *
 * Multi-tenancy: every business table carries `org_id`, and every query in
 * the services filters on it. One organization = one customer of the SaaS.
 *
 * Omnichannel model: all channels (phone, SMS, WhatsApp, web chat) write to
 * the same `conversations` and `messages` tables, linked to one `contact`, so
 * the AI and human agents see a customer's full history in one place.
 *
 * See docs/DATABASE.md for the ER diagram and design notes.
 */
import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  vector,
} from "drizzle-orm/pg-core";

/** Embedding size of OpenAI text-embedding-3-small. Change with the model. */
export const EMBEDDING_DIMENSIONS = 1536;

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());
const orgId = () =>
  uuid("org_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" });

/* ------------------------------------------------------------------ enums */

export const memberRole = pgEnum("member_role", ["owner", "admin", "agent"]);
export const channelType = pgEnum("channel_type", ["phone", "sms", "whatsapp", "webchat"]);
export const channelProvider = pgEnum("channel_provider", ["twilio", "vapi", "internal"]);
export const conversationStatus = pgEnum("conversation_status", [
  "ai_active", // the AI is handling it
  "handover", // AI asked for a human; waiting for one to pick it up
  "human_active", // a team member has taken over; AI stays silent
  "closed",
]);
export const messageDirection = pgEnum("message_direction", ["inbound", "outbound"]);
export const messageAuthor = pgEnum("message_author", ["contact", "ai", "human", "system"]);
export const messageStatus = pgEnum("message_status", [
  "received",
  "queued",
  "sent",
  "delivered",
  "read",
  "failed",
]);
export const callDirection = pgEnum("call_direction", ["inbound", "outbound"]);
export const docSource = pgEnum("doc_source", ["text", "url", "file"]);
export const docStatus = pgEnum("doc_status", ["processing", "ready", "failed"]);
export const actionType = pgEnum("action_type", ["booking_request", "callback", "handover", "follow_up"]);
export const actionStatus = pgEnum("action_status", ["open", "done", "cancelled"]);
export const usageKind = pgEnum("usage_kind", [
  "ai_tokens",
  "voice_seconds",
  "sms_messages",
  "whatsapp_messages",
]);

/* -------------------------------------------------------- tenancy & users */

export const organizations = pgTable("organizations", {
  id: id(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  timezone: text("timezone").notNull().default("Australia/Sydney"),
  plan: text("plan").notNull().default("trial"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const users = pgTable("users", {
  id: id(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  name: text("name").notNull(),
  createdAt: createdAt(),
});

export const memberships = pgTable(
  "memberships",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    orgId: orgId(),
    role: memberRole("role").notNull().default("agent"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("memberships_user_org_uq").on(t.userId, t.orgId)],
);

/* ------------------------------------------------------------- AI agents */

/** Business hours per weekday, e.g. { mon: ["09:00","17:00"], sun: null }. */
export type BusinessHours = Record<string, [string, string] | null>;

export interface NotifyOn {
  /** Summary after every call the AI handled. */
  calls: boolean;
  /** New booking or callback request from a chat or message. */
  tasks: boolean;
  /** The AI handed a conversation to the team. */
  handovers: boolean;
}

export const agents = pgTable(
  "agents",
  {
    id: id(),
    orgId: orgId(),
    name: text("name").notNull(),
    /** Who the agent is and how it should behave (written by the business). */
    instructions: text("instructions").notNull(),
    greeting: text("greeting").notNull(),
    language: text("language").notNull().default("en-AU"),
    /** Text-to-speech voice used on calls (Vapi voice provider + voice id). */
    voiceProvider: text("voice_provider").notNull().default("vapi"),
    voiceId: text("voice_id").notNull().default("Elliot"),
    /** Optional per-agent model override; falls back to OPENAI_MODEL. */
    model: text("model"),
    /** Number calls are transferred to on handover (E.164). */
    transferPhone: text("transfer_phone"),
    /** Extra rules for when to hand over to a human. */
    handoverRules: text("handover_rules"),
    businessHours: jsonb("business_hours").$type<BusinessHours>(),
    /** Owner alerts: summaries texted to the owner's own phone (E.164). */
    notifyPhone: text("notify_phone"),
    notifyVia: text("notify_via").$type<"sms" | "whatsapp">().notNull().default("sms"),
    notifyOn: jsonb("notify_on").$type<NotifyOn>().notNull().default({ calls: true, tasks: true, handovers: true }),
    isDefault: boolean("is_default").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("agents_org_idx").on(t.orgId)],
);

/* --------------------------------------------------------------- channels */

export const channels = pgTable(
  "channels",
  {
    id: id(),
    orgId: orgId(),
    agentId: uuid("agent_id").references(() => agents.id, { onDelete: "set null" }),
    type: channelType("type").notNull(),
    name: text("name").notNull(),
    /** E.164 number for phone/SMS/WhatsApp, or the public widget key for web chat. */
    address: text("address").notNull(),
    provider: channelProvider("provider").notNull(),
    /** Provider id, e.g. the Vapi phoneNumberId for a phone channel. */
    externalId: text("external_id"),
    config: jsonb("config").$type<Record<string, unknown>>().notNull().default({}),
    enabled: boolean("enabled").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    // An inbound number/widget key must map to exactly one tenant.
    uniqueIndex("channels_type_address_uq").on(t.type, t.address),
    index("channels_org_idx").on(t.orgId),
    index("channels_external_idx").on(t.externalId),
  ],
);

/* -------------------------------------------------------------- contacts */

export const contacts = pgTable(
  "contacts",
  {
    id: id(),
    orgId: orgId(),
    name: text("name"),
    /** E.164. Shared by phone, SMS and WhatsApp, so one person = one contact. */
    phone: text("phone"),
    email: text("email"),
    /** Anonymous web chat visitor id until they share a phone/email. */
    webchatVisitorId: text("webchat_visitor_id"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("contacts_org_phone_uq").on(t.orgId, t.phone),
    uniqueIndex("contacts_org_visitor_uq").on(t.orgId, t.webchatVisitorId),
  ],
);

/* --------------------------------------------------------- conversations */

export const conversations = pgTable(
  "conversations",
  {
    id: id(),
    orgId: orgId(),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "cascade" }),
    channelId: uuid("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "cascade" }),
    agentId: uuid("agent_id").references(() => agents.id, { onDelete: "set null" }),
    status: conversationStatus("status").notNull().default("ai_active"),
    assignedUserId: uuid("assigned_user_id").references(() => users.id, { onDelete: "set null" }),
    /** AI-written summary, refreshed on handover and at the end of calls. */
    summary: text("summary"),
    handoverReason: text("handover_reason"),
    /** Provider session id: Vapi call id or web chat session id. */
    externalId: text("external_id"),
    lastMessageAt: timestamp("last_message_at", { withTimezone: true }).notNull().defaultNow(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("conversations_org_last_idx").on(t.orgId, t.lastMessageAt),
    index("conversations_contact_idx").on(t.contactId),
    index("conversations_external_idx").on(t.externalId),
  ],
);

export const messages = pgTable(
  "messages",
  {
    id: id(),
    orgId: orgId(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    direction: messageDirection("direction").notNull(),
    author: messageAuthor("author").notNull(),
    authorUserId: uuid("author_user_id").references(() => users.id, { onDelete: "set null" }),
    body: text("body").notNull(),
    status: messageStatus("status").notNull(),
    /** Provider message id (Twilio MessageSid) for delivery receipts. */
    externalId: text("external_id"),
    error: text("error"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [
    index("messages_conversation_created_idx").on(t.conversationId, t.createdAt),
    index("messages_external_idx").on(t.externalId),
  ],
);

/* ------------------------------------------------------------------ calls */

export const calls = pgTable(
  "calls",
  {
    id: id(),
    orgId: orgId(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    channelId: uuid("channel_id").references(() => channels.id, { onDelete: "set null" }),
    vapiCallId: text("vapi_call_id").unique(),
    direction: callDirection("direction").notNull(),
    fromNumber: text("from_number"),
    toNumber: text("to_number"),
    status: text("status").notNull().default("queued"),
    purpose: text("purpose"),
    endedReason: text("ended_reason"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    durationSeconds: integer("duration_seconds"),
    recordingUrl: text("recording_url"),
    summary: text("summary"),
    transcript: text("transcript"),
    costUsd: numeric("cost_usd", { precision: 10, scale: 4 }),
    createdAt: createdAt(),
  },
  (t) => [index("calls_org_created_idx").on(t.orgId, t.createdAt)],
);

/* ------------------------------------------------------- knowledge (RAG) */

export const knowledgeDocuments = pgTable(
  "knowledge_documents",
  {
    id: id(),
    orgId: orgId(),
    title: text("title").notNull(),
    sourceType: docSource("source_type").notNull().default("text"),
    sourceUrl: text("source_url"),
    content: text("content").notNull(),
    status: docStatus("status").notNull().default("processing"),
    error: text("error"),
    chunkCount: integer("chunk_count").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("knowledge_documents_org_idx").on(t.orgId)],
);

export const knowledgeChunks = pgTable(
  "knowledge_chunks",
  {
    id: id(),
    orgId: orgId(),
    documentId: uuid("document_id")
      .notNull()
      .references(() => knowledgeDocuments.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    content: text("content").notNull(),
    embedding: vector("embedding", { dimensions: EMBEDDING_DIMENSIONS }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("knowledge_chunks_org_idx").on(t.orgId),
    // Approximate nearest-neighbour index for cosine similarity search.
    index("knowledge_chunks_embedding_hnsw").using("hnsw", t.embedding.op("vector_cosine_ops")),
  ],
);

/* ------------------------------------------- actions the AI creates (tools) */

export const actionItems = pgTable(
  "action_items",
  {
    id: id(),
    orgId: orgId(),
    conversationId: uuid("conversation_id").references(() => conversations.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id").references(() => contacts.id, { onDelete: "set null" }),
    type: actionType("type").notNull(),
    status: actionStatus("status").notNull().default("open"),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (t) => [index("action_items_org_status_idx").on(t.orgId, t.status)],
);

/* ------------------------------------------------------- owner alerts */

/** Every alert texted to a business owner (also shown in the dashboard). */
export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    orgId: orgId(),
    kind: text("kind").$type<"call" | "task" | "handover" | "test">().notNull(),
    via: text("via").$type<"sms" | "whatsapp">().notNull(),
    to: text("to").notNull(),
    body: text("body").notNull(),
    /** sent | simulated | failed */
    status: text("status").notNull(),
    error: text("error"),
    /** What the alert is about, e.g. "call:<id>"; one alert per ref. */
    ref: text("ref"),
    createdAt: createdAt(),
  },
  (t) => [
    index("notifications_org_idx").on(t.orgId, t.createdAt),
    uniqueIndex("notifications_ref_uq").on(t.orgId, t.ref),
  ],
);

/* -------------------------------------------- webhook log & idempotency */

export const webhookEvents = pgTable(
  "webhook_events",
  {
    id: id(),
    provider: text("provider").notNull(),
    eventType: text("event_type").notNull(),
    /** Provider's unique id for the event; duplicates are ignored. */
    externalId: text("external_id").notNull(),
    payload: jsonb("payload").notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    error: text("error"),
  },
  (t) => [uniqueIndex("webhook_events_provider_external_uq").on(t.provider, t.externalId)],
);

/* -------------------------------------------------- usage (for billing) */

export const usageRecords = pgTable(
  "usage_records",
  {
    id: id(),
    orgId: orgId(),
    kind: usageKind("kind").notNull(),
    quantity: integer("quantity").notNull(),
    costUsd: numeric("cost_usd", { precision: 10, scale: 4 }),
    refId: text("ref_id"),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("usage_org_time_idx").on(t.orgId, t.occurredAt)],
);

/* ---------------------------------------------------------- row types */

export type Organization = typeof organizations.$inferSelect;
export type User = typeof users.$inferSelect;
export type Agent = typeof agents.$inferSelect;
export type Channel = typeof channels.$inferSelect;
export type Contact = typeof contacts.$inferSelect;
export type Conversation = typeof conversations.$inferSelect;
export type Message = typeof messages.$inferSelect;
export type Call = typeof calls.$inferSelect;
export type KnowledgeDocument = typeof knowledgeDocuments.$inferSelect;
export type ActionItem = typeof actionItems.$inferSelect;

/** Used by the seed script to reset demo data. */
export const ALL_TABLES_SQL = sql`
  TRUNCATE notifications, usage_records, webhook_events, action_items, knowledge_chunks,
  knowledge_documents, calls, messages, conversations, contacts, channels,
  agents, memberships, users, organizations CASCADE`;
