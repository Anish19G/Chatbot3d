/**
 * The omnichannel conversation pipeline.
 *
 * Every inbound text message, whatever the channel, goes through
 * handleInbound():
 *
 *   resolve tenant from channel -> upsert contact -> find/open conversation
 *   -> save inbound message -> (AI active?) orchestrator.reply()
 *   -> save + deliver outbound message -> publish live events
 *
 * It also holds the dashboard operations: list, read, human reply,
 * take over / hand back to AI / close.
 */
import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { and, asc, desc, eq, gt, inArray, ne, sql, type SQL } from "drizzle-orm";
import { DB, type Database } from "../db/db.module.js";
import {
  agents,
  calls,
  channels,
  contacts,
  conversations,
  messages,
  type Channel,
  type Contact,
  type Conversation,
  type Message,
} from "../db/schema.js";
import type { ChannelKind } from "../ai/prompt.js";
import { OrchestratorService } from "../ai/orchestrator.service.js";
import { EventsService } from "../events/events.service.js";
import { TwilioService } from "../integrations/twilio.service.js";
import { UsageService } from "../usage/usage.service.js";

/** A text conversation is reused if the last message is newer than this. */
const SESSION_WINDOW_MS = 24 * 60 * 60 * 1000;

export interface InboundInput {
  channel: Channel;
  /** E.164 phone for SMS/WhatsApp, visitor id for web chat. */
  from: string;
  body: string;
  externalId?: string;
  profileName?: string;
  /** Reply style override, e.g. "phone" when web chat is spoken aloud. */
  style?: ChannelKind;
}

export interface InboundResult {
  conversation: Conversation;
  inbound: Message;
  reply?: Message;
}

type Status = Conversation["status"];

@Injectable()
export class ConversationsService {
  private readonly logger = new Logger(ConversationsService.name);

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly orchestrator: OrchestratorService,
    private readonly events: EventsService,
    private readonly twilio: TwilioService,
    private readonly usage: UsageService,
  ) {}

  /* ------------------------------------------------------ inbound pipeline */

  async handleInbound(input: InboundInput): Promise<InboundResult> {
    const body = input.body.trim().slice(0, 4000);
    if (!body) throw new BadRequestException("Empty message");

    const contact = await this.upsertContact(input);
    const conversation = await this.openConversation(input.channel, contact);
    const inbound = await this.addMessage(conversation, {
      direction: "inbound",
      author: "contact",
      body,
      status: "received",
      externalId: input.externalId,
    });

    // A human has the conversation (or is about to): the AI stays quiet.
    if (conversation.status !== "ai_active") {
      return { conversation, inbound };
    }

    const ai = await this.orchestrator.reply(conversation.id, { style: input.style });
    await this.usage.record(conversation.orgId, "ai_tokens", ai.tokens, conversation.id);
    const reply = await this.addMessage(conversation, {
      direction: "outbound",
      author: "ai",
      body: ai.text,
      status: "queued",
      metadata: ai.toolsUsed.length ? { tools: ai.toolsUsed } : {},
    });
    await this.deliver(reply, input.channel, contact);

    if (ai.handoverReason) await this.refreshSummary(conversation.id);
    const [fresh] = await this.db.select().from(conversations).where(eq(conversations.id, conversation.id));
    return { conversation: fresh, inbound, reply };
  }

  private async upsertContact(input: InboundInput): Promise<Contact> {
    const orgId = input.channel.orgId;
    const isWebchat = input.channel.type === "webchat";
    const key = isWebchat ? eq(contacts.webchatVisitorId, input.from) : eq(contacts.phone, input.from);
    const [existing] = await this.db.select().from(contacts).where(and(eq(contacts.orgId, orgId), key));
    if (existing) {
      if (!existing.name && input.profileName) {
        await this.db.update(contacts).set({ name: input.profileName }).where(eq(contacts.id, existing.id));
        existing.name = input.profileName;
      }
      return existing;
    }
    const [created] = await this.db
      .insert(contacts)
      .values({
        orgId,
        name: input.profileName ?? null,
        ...(isWebchat ? { webchatVisitorId: input.from } : { phone: input.from }),
      })
      .onConflictDoNothing()
      .returning();
    if (created) return created;
    // Lost a race with a concurrent insert: read the winner.
    const [again] = await this.db.select().from(contacts).where(and(eq(contacts.orgId, orgId), key));
    return again;
  }

  private async openConversation(channel: Channel, contact: Contact): Promise<Conversation> {
    const since = new Date(Date.now() - SESSION_WINDOW_MS);
    const [open] = await this.db
      .select()
      .from(conversations)
      .where(
        and(
          eq(conversations.channelId, channel.id),
          eq(conversations.contactId, contact.id),
          ne(conversations.status, "closed"),
          gt(conversations.lastMessageAt, since),
        ),
      )
      .orderBy(desc(conversations.lastMessageAt))
      .limit(1);
    if (open) return open;

    const agentId = channel.agentId ?? (await this.defaultAgentId(channel.orgId));
    const [created] = await this.db
      .insert(conversations)
      .values({ orgId: channel.orgId, contactId: contact.id, channelId: channel.id, agentId })
      .returning();
    this.events.publish(channel.orgId, "conversation.updated", { id: created.id, status: created.status, created: true });
    return created;
  }

  async defaultAgentId(orgId: string): Promise<string> {
    const [agent] = await this.db
      .select({ id: agents.id })
      .from(agents)
      .where(eq(agents.orgId, orgId))
      .orderBy(desc(agents.isDefault), asc(agents.createdAt))
      .limit(1);
    if (!agent) throw new BadRequestException("This organization has no AI agent configured");
    return agent.id;
  }

  async addMessage(
    conversation: Pick<Conversation, "id" | "orgId">,
    m: Pick<Message, "direction" | "author" | "body" | "status"> &
      Partial<Pick<Message, "externalId" | "authorUserId" | "metadata">>,
  ): Promise<Message> {
    const [msg] = await this.db
      .insert(messages)
      .values({ ...m, orgId: conversation.orgId, conversationId: conversation.id, externalId: m.externalId ?? null })
      .returning();
    await this.db
      .update(conversations)
      .set({ lastMessageAt: msg.createdAt })
      .where(eq(conversations.id, conversation.id));
    this.events.publish(conversation.orgId, "message.created", { conversationId: conversation.id, message: msg });
    return msg;
  }

  /** Sends an outbound message over its channel and records the result. */
  private async deliver(msg: Message, channel: Channel, contact: Contact) {
    if (channel.type === "webchat") {
      // Web chat visitors fetch replies from the API; nothing to push.
      await this.setMessageStatus(msg, "sent");
      return;
    }
    if (channel.type === "phone" || !contact.phone) {
      await this.setMessageStatus(msg, "failed", "No deliverable address for this channel");
      return;
    }
    const kind = channel.type; // "sms" | "whatsapp"
    const res = await this.twilio.send(kind, channel.address, contact.phone, msg.body);
    await this.setMessageStatus(msg, res.status === "failed" ? "failed" : res.status, res.error, res.sid || undefined);
    if (res.status !== "failed") {
      await this.usage.record(msg.orgId, kind === "sms" ? "sms_messages" : "whatsapp_messages", 1, res.sid);
    }
  }

  private async setMessageStatus(msg: Message, status: Message["status"], error?: string, externalId?: string) {
    await this.db
      .update(messages)
      .set({ status, error: error ?? null, ...(externalId ? { externalId } : {}) })
      .where(eq(messages.id, msg.id));
    Object.assign(msg, { status, error: error ?? null, externalId: externalId ?? msg.externalId });
    this.events.publish(msg.orgId, "message.updated", { conversationId: msg.conversationId, id: msg.id, status });
  }

  /** Twilio delivery receipts (queued -> sent -> delivered / failed / read). */
  async applyDeliveryStatus(externalId: string, twilioStatus: string, errorCode?: string) {
    const map: Record<string, Message["status"]> = {
      queued: "queued",
      accepted: "queued",
      sending: "queued",
      sent: "sent",
      delivered: "delivered",
      read: "read",
      failed: "failed",
      undelivered: "failed",
    };
    const status = map[twilioStatus];
    if (!status) return;
    const [msg] = await this.db.select().from(messages).where(eq(messages.externalId, externalId));
    if (!msg) return;
    await this.setMessageStatus(msg, status, errorCode ? `Twilio error ${errorCode}` : undefined);
  }

  /* --------------------------------------------------- dashboard queries */

  async list(orgId: string, filters: { status?: string; channel?: string; limit?: number }) {
    const where: SQL[] = [eq(conversations.orgId, orgId)];
    if (filters.status === "open") where.push(ne(conversations.status, "closed"));
    else if (filters.status) where.push(eq(conversations.status, filters.status as Status));
    if (filters.channel) where.push(eq(channels.type, filters.channel as Channel["type"]));

    const lastMessage = sql<string>`(
      select m.body from ${messages} m where m.conversation_id = ${conversations.id}
      order by m.created_at desc limit 1)`;

    return this.db
      .select({
        id: conversations.id,
        status: conversations.status,
        lastMessageAt: conversations.lastMessageAt,
        handoverReason: conversations.handoverReason,
        summary: conversations.summary,
        channel: { id: channels.id, type: channels.type, name: channels.name },
        contact: { id: contacts.id, name: contacts.name, phone: contacts.phone, email: contacts.email },
        lastMessage,
      })
      .from(conversations)
      .innerJoin(channels, eq(channels.id, conversations.channelId))
      .innerJoin(contacts, eq(contacts.id, conversations.contactId))
      .where(and(...where))
      .orderBy(desc(conversations.lastMessageAt))
      .limit(Math.min(filters.limit ?? 50, 200));
  }

  async get(orgId: string, id: string) {
    const [row] = await this.db
      .select({ conversation: conversations, channel: channels, contact: contacts })
      .from(conversations)
      .innerJoin(channels, eq(channels.id, conversations.channelId))
      .innerJoin(contacts, eq(contacts.id, conversations.contactId))
      .where(and(eq(conversations.orgId, orgId), eq(conversations.id, id)));
    if (!row) throw new NotFoundException("Conversation not found");
    const thread = await this.db
      .select()
      .from(messages)
      .where(eq(messages.conversationId, id))
      .orderBy(asc(messages.createdAt));
    const callRows = await this.db.select().from(calls).where(eq(calls.conversationId, id));
    return { ...row.conversation, channel: row.channel, contact: row.contact, messages: thread, calls: callRows };
  }

  /* -------------------------------------------------- human operations */

  async humanReply(orgId: string, id: string, userId: string, body: string) {
    const convo = await this.get(orgId, id);
    if (convo.channel.type === "phone") throw new BadRequestException("Cannot send text into a phone call");
    if (convo.status !== "human_active") await this.setStatus(orgId, id, "human_active", userId);
    const msg = await this.addMessage(convo, {
      direction: "outbound",
      author: "human",
      authorUserId: userId,
      body: body.trim(),
      status: "queued",
    });
    await this.deliver(msg, convo.channel, convo.contact);
    return msg;
  }

  async setStatus(orgId: string, id: string, status: Status, userId?: string) {
    const convo = await this.get(orgId, id);
    const patch: Partial<Conversation> = { status };
    if (status === "human_active") patch.assignedUserId = userId ?? null;
    if (status === "ai_active") patch.handoverReason = null;
    if (status === "closed") patch.closedAt = new Date();
    await this.db.update(conversations).set(patch).where(eq(conversations.id, id));

    const note: Record<Status, string> = {
      human_active: "A team member joined the conversation.",
      ai_active: "Conversation handed back to the AI assistant.",
      closed: "Conversation closed.",
      handover: "Waiting for a team member.",
    };
    await this.addMessage(convo, { direction: "outbound", author: "system", body: note[status], status: "sent" });
    if (status === "closed") await this.refreshSummary(id);
    this.events.publish(orgId, "conversation.updated", { id, status });
    return { id, status };
  }

  /** Writes an AI summary to the conversation (used across channels later). */
  async refreshSummary(conversationId: string) {
    const thread = await this.db
      .select({ author: messages.author, body: messages.body })
      .from(messages)
      .where(and(eq(messages.conversationId, conversationId), inArray(messages.author, ["contact", "ai", "human"])))
      .orderBy(asc(messages.createdAt));
    if (thread.length < 2) return;
    const transcript = thread.map((m) => `${m.author === "contact" ? "Customer" : "Business"}: ${m.body}`).join("\n");
    const summary = await this.orchestrator.summarize(transcript);
    if (summary) await this.db.update(conversations).set({ summary }).where(eq(conversations.id, conversationId));
  }

  /** Web chat: messages after a timestamp, for the widget to poll. */
  async messagesSince(conversationId: string, after?: Date) {
    const where = [eq(messages.conversationId, conversationId), ne(messages.author, "contact")];
    if (after) where.push(gt(messages.createdAt, after));
    return this.db
      .select({ id: messages.id, author: messages.author, body: messages.body, createdAt: messages.createdAt })
      .from(messages)
      .where(and(...where))
      .orderBy(asc(messages.createdAt));
  }
}
