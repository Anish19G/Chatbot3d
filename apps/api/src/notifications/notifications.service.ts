/**
 * Owner alerts: texts the business owner a short summary when the AI
 * handles something, so they don't need the dashboard open.
 *
 *   call ended            -> "AI answered a call from …" + summary + requests
 *   booking/callback      -> from chats and messages (calls include them in
 *                            the call summary instead, to avoid two texts)
 *   handover to the team  -> who, why, and a link
 *
 * Sent by SMS or WhatsApp from the business's own Aura number, to the phone
 * set on the AI agent page. Listens to the in-process event bus, so the
 * services that create calls and tasks don't need to know about alerts.
 * Every alert is logged in `notifications` (one per call/task/handover).
 */
import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { and, asc, desc, eq } from "drizzle-orm";
import type { Subscription } from "rxjs";
import { DB, type Database } from "../db/db.module.js";
import { ENV, type Env } from "../config/env.js";
import { actionItems, agents, calls, channels, contacts, conversations, notifications, type Agent } from "../db/schema.js";
import { EventsService, type AppEvent } from "../events/events.service.js";
import { TwilioService } from "../integrations/twilio.service.js";

type Kind = "call" | "task" | "handover" | "test";
const SMS_LIMIT = 600; // about 4 SMS segments

@Injectable()
export class NotificationsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationsService.name);
  private sub?: Subscription;

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    private readonly events: EventsService,
    private readonly twilio: TwilioService,
  ) {}

  onModuleInit() {
    this.sub = this.events.all().subscribe((e) => {
      this.handle(e).catch((err) => this.logger.warn(`Owner alert failed: ${(err as Error).message}`));
    });
  }

  onModuleDestroy() {
    this.sub?.unsubscribe();
  }

  list(orgId: string) {
    return this.db
      .select()
      .from(notifications)
      .where(eq(notifications.orgId, orgId))
      .orderBy(desc(notifications.createdAt))
      .limit(20);
  }

  /** Sends a sample alert so the owner can check it reaches their phone. */
  async sendTest(orgId: string) {
    const agent = await this.agentFor(orgId);
    if (!agent?.notifyPhone) return { ok: false, error: "Add your mobile number under Owner alerts and save first." };
    const text = `Aura: this is a test alert. You'll get texts like this when ${agent.name} answers a missed call, takes a booking or needs you. Details: ${this.link("/inbox")}`;
    return this.send(orgId, agent, "test", text, null);
  }

  private async handle(e: AppEvent) {
    if (e.type === "call.updated" && e.data.status === "ended" && typeof e.data.id === "string") {
      await this.onCallEnded(e.orgId, e.data.id);
    } else if (e.type === "action.created" && typeof e.data.id === "string") {
      await this.onTask(e.orgId, e.data.id);
    } else if (e.type === "conversation.updated" && e.data.status === "handover" && typeof e.data.id === "string") {
      await this.onHandover(e.orgId, e.data.id);
    }
  }

  private async onCallEnded(orgId: string, callId: string) {
    const agent = await this.agentFor(orgId);
    if (!agent?.notifyPhone || !agent.notifyOn.calls) return;
    const [row] = await this.db
      .select({ call: calls, contact: contacts })
      .from(calls)
      .innerJoin(conversations, eq(conversations.id, calls.conversationId))
      .innerJoin(contacts, eq(contacts.id, conversations.contactId))
      .where(and(eq(calls.orgId, orgId), eq(calls.id, callId)));
    if (!row) return;
    const { call, contact } = row;
    const requests = await this.db
      .select({ type: actionItems.type, payload: actionItems.payload })
      .from(actionItems)
      .where(eq(actionItems.conversationId, call.conversationId))
      .orderBy(asc(actionItems.createdAt));

    const who = describeContact(contact.name, call.direction === "outbound" ? call.toNumber : call.fromNumber ?? contact.phone);
    const head =
      call.purpose === "Browser voice test"
        ? `Aura (test call): ${agent.name} talked with you in the browser`
        : call.direction === "outbound"
          ? `Aura: ${agent.name} called ${who}`
          : `Aura: ${agent.name} answered a call from ${who}`;
    const lines = [
      `${head}${call.durationSeconds ? ` (${duration(call.durationSeconds)})` : ""}.`,
      call.summary ? clip(call.summary, 300) : "",
      ...requests.map((r) => `- ${describeRequest(r.type, r.payload)}`),
      `Details: ${this.link(`/inbox/${call.conversationId}`)}`,
    ];
    await this.send(orgId, agent, "call", lines.filter(Boolean).join("\n"), `call:${callId}`);
  }

  private async onTask(orgId: string, actionId: string) {
    const [row] = await this.db
      .select({ item: actionItems, contact: contacts, channelType: channels.type })
      .from(actionItems)
      .innerJoin(conversations, eq(conversations.id, actionItems.conversationId))
      .innerJoin(channels, eq(channels.id, conversations.channelId))
      .leftJoin(contacts, eq(contacts.id, actionItems.contactId))
      .where(and(eq(actionItems.orgId, orgId), eq(actionItems.id, actionId)));
    // Handovers get their own alert; requests made on calls go in the call summary.
    if (!row || row.item.type === "handover" || row.channelType === "phone") return;
    const agent = await this.agentFor(orgId);
    if (!agent?.notifyPhone || !agent.notifyOn.tasks) return;
    const who = describeContact(row.contact?.name ?? null, row.contact?.phone ?? null);
    const text = [
      `Aura: new ${row.item.type === "booking_request" ? "booking request" : "callback request"} from ${who} (${channelName(row.channelType)}).`,
      describeRequest(row.item.type, row.item.payload),
      `Confirm it: ${this.link("/tasks")}`,
    ].join("\n");
    await this.send(orgId, agent, "task", text, `task:${actionId}`);
  }

  private async onHandover(orgId: string, conversationId: string) {
    const agent = await this.agentFor(orgId);
    if (!agent?.notifyPhone || !agent.notifyOn.handovers) return;
    const [row] = await this.db
      .select({ convo: conversations, contact: contacts, channelType: channels.type })
      .from(conversations)
      .innerJoin(contacts, eq(contacts.id, conversations.contactId))
      .innerJoin(channels, eq(channels.id, conversations.channelId))
      .where(and(eq(conversations.orgId, orgId), eq(conversations.id, conversationId)));
    if (!row) return;
    const who = describeContact(row.contact.name, row.contact.phone);
    const text = [
      `Aura: ${who} needs a person (${channelName(row.channelType)}).`,
      row.convo.handoverReason ? `Reason: ${clip(row.convo.handoverReason, 200)}` : "",
      `Reply: ${this.link(`/inbox/${conversationId}`)}`,
    ]
      .filter(Boolean)
      .join("\n");
    // Repeated events for the same handover arrive within seconds: one text per 10 minutes.
    await this.send(orgId, agent, "handover", text, `handover:${conversationId}:${Math.floor(Date.now() / 600_000)}`);
  }

  private async send(orgId: string, agent: Agent, kind: Kind, body: string, ref: string | null) {
    const text = clip(body, SMS_LIMIT);
    const to = agent.notifyPhone!;
    // Claim the ref first, so two events for the same thing send one text.
    const [row] = await this.db
      .insert(notifications)
      .values({ orgId, kind, via: agent.notifyVia, to, body: text, status: "sending", ref })
      .onConflictDoNothing()
      .returning();
    if (!row) return { ok: false, error: "Already sent" };

    const from = await this.senderFor(orgId, agent.notifyVia);
    if (!from) {
      const error = `Add an ${agent.notifyVia === "whatsapp" ? "WhatsApp" : "SMS"} channel (your Aura number) to send alerts.`;
      await this.db.update(notifications).set({ status: "failed", error }).where(eq(notifications.id, row.id));
      return { ok: false, error };
    }
    const result = await this.twilio.send(agent.notifyVia, from, to, text);
    const status = result.status === "failed" ? "failed" : result.simulated ? "simulated" : "sent";
    await this.db
      .update(notifications)
      .set({ status, error: result.error ?? null })
      .where(eq(notifications.id, row.id));
    return { ok: status !== "failed", status, error: result.error };
  }

  private async senderFor(orgId: string, via: "sms" | "whatsapp") {
    const [c] = await this.db
      .select({ address: channels.address })
      .from(channels)
      .where(and(eq(channels.orgId, orgId), eq(channels.type, via), eq(channels.enabled, true)))
      .limit(1);
    return c?.address;
  }

  private async agentFor(orgId: string) {
    const [a] = await this.db
      .select()
      .from(agents)
      .where(eq(agents.orgId, orgId))
      .orderBy(desc(agents.isDefault), asc(agents.createdAt))
      .limit(1);
    return a;
  }

  private link(path: string) {
    return `${this.env.dashboardUrl}${path}`;
  }
}

function clip(s: string, n: number) {
  const t = s.replace(/\s+\n/g, "\n").trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
}

function duration(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m ? `${m}m ${s}s` : `${s}s`;
}

function describeContact(name: string | null, phone: string | null) {
  if (name && phone) return `${name}, ${phone}`;
  return name ?? phone ?? "a customer";
}

function channelName(type: string) {
  return ({ phone: "call", sms: "SMS", whatsapp: "WhatsApp", webchat: "website chat" } as Record<string, string>)[type] ?? type;
}

function describeRequest(type: string, payload: Record<string, unknown>) {
  const p = (k: string) => (typeof payload[k] === "string" && payload[k] ? String(payload[k]) : "");
  const line = (parts: string[], note: string) => parts.filter(Boolean).join(" ") + (note ? `: ${note}` : "");
  if (type === "booking_request") {
    return line(["Booking", p("service"), p("preferred_time") && `for ${p("preferred_time")}`, p("phone") && `(${p("phone")})`], p("notes"));
  }
  if (type === "callback") {
    return line(["Callback", p("phone") && `to ${p("phone")}`, p("preferred_time") && `(${p("preferred_time")})`], p("reason"));
  }
  return type;
}
