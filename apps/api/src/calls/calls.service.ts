/**
 * Voice calls (Vapi).
 *
 * Inbound:  Vapi -> assistant-request -> we create contact/conversation/call
 *           rows and answer with an assistant built from the tenant's agent.
 * During:   Vapi -> tool-calls -> ToolsService (same tools as text channels).
 * After:    Vapi -> end-of-call-report -> transcript, summary, recording, cost.
 * Outbound: dashboard -> startOutbound() -> Vapi POST /call.
 */
import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { and, desc, eq, or } from "drizzle-orm";
import { DB, type Database } from "../db/db.module.js";
import {
  agents,
  calls,
  channels,
  contacts,
  conversations,
  messages,
  organizations,
  type Agent,
  type Channel,
  type Contact,
} from "../db/schema.js";
import { VapiService } from "../integrations/vapi.service.js";
import { ToolsService } from "../ai/tools.service.js";
import { OrchestratorService } from "../ai/orchestrator.service.js";
import { buildInstructions } from "../ai/prompt.js";
import { EventsService } from "../events/events.service.js";
import { UsageService } from "../usage/usage.service.js";
import { ConversationsService } from "../conversations/conversations.service.js";

/** Minimal shape of the parts of Vapi's call object we use. */
export interface VapiCall {
  id: string;
  type?: string;
  phoneNumberId?: string;
  phoneNumber?: { id?: string; number?: string };
  customer?: { number?: string; name?: string };
  metadata?: Record<string, string>;
}

@Injectable()
export class CallsService {
  private readonly logger = new Logger(CallsService.name);

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly vapi: VapiService,
    private readonly tools: ToolsService,
    private readonly orchestrator: OrchestratorService,
    private readonly conversations: ConversationsService,
    private readonly events: EventsService,
    private readonly usage: UsageService,
  ) {}

  list(orgId: string) {
    return this.db
      .select({
        id: calls.id,
        conversationId: calls.conversationId,
        direction: calls.direction,
        fromNumber: calls.fromNumber,
        toNumber: calls.toNumber,
        status: calls.status,
        purpose: calls.purpose,
        durationSeconds: calls.durationSeconds,
        summary: calls.summary,
        recordingUrl: calls.recordingUrl,
        endedReason: calls.endedReason,
        costUsd: calls.costUsd,
        createdAt: calls.createdAt,
        contactName: contacts.name,
      })
      .from(calls)
      .innerJoin(conversations, eq(conversations.id, calls.conversationId))
      .innerJoin(contacts, eq(contacts.id, conversations.contactId))
      .where(eq(calls.orgId, orgId))
      .orderBy(desc(calls.createdAt))
      .limit(100);
  }

  /* ------------------------------------------------------------ inbound */

  /** Responds to Vapi's assistant-request (must finish within 7.5 s). */
  async assistantForInboundCall(call: VapiCall) {
    const channel = await this.findPhoneChannel(call);
    if (!channel) {
      this.logger.warn(`No phone channel for Vapi number ${call.phoneNumberId ?? call.phoneNumber?.number}`);
      return { error: "This number is not connected to an Aura account." };
    }
    const callerNumber = call.customer?.number ?? "unknown";
    const contact = await this.upsertCaller(channel.orgId, callerNumber);
    const { agent, org } = await this.agentFor(channel);

    const [conversation] = await this.db
      .insert(conversations)
      .values({ orgId: channel.orgId, contactId: contact.id, channelId: channel.id, agentId: agent.id, externalId: call.id })
      .returning();
    await this.db
      .insert(calls)
      .values({
        orgId: channel.orgId,
        conversationId: conversation.id,
        channelId: channel.id,
        vapiCallId: call.id,
        direction: "inbound",
        fromNumber: callerNumber,
        toNumber: channel.address,
        status: "ringing",
      })
      .onConflictDoNothing();
    this.events.publish(channel.orgId, "call.updated", { vapiCallId: call.id, status: "ringing", direction: "inbound" });

    const instructions = buildInstructions({
      org,
      agent,
      channel: "phone",
      contact,
      history: await this.earlierSummaries(contact.id),
    });
    // The model already knows the caller's name from the instructions and
    // greets them personally after this opening line.
    const firstMessage = agent.greeting;
    return {
      assistant: this.vapi.buildAssistant({
        agent,
        instructions,
        firstMessage,
        metadata: { orgId: channel.orgId, conversationId: conversation.id },
      }),
    };
  }

  /* ----------------------------------------------------------- outbound */

  async startOutbound(orgId: string, input: { to: string; name?: string; purpose: string; channelId?: string }) {
    if (!/^\+[1-9]\d{7,14}$/.test(input.to)) throw new BadRequestException("Number must be in E.164 format, e.g. +61412345678");

    const [channel] = await this.db
      .select()
      .from(channels)
      .where(
        and(
          eq(channels.orgId, orgId),
          eq(channels.type, "phone"),
          eq(channels.enabled, true),
          ...(input.channelId ? [eq(channels.id, input.channelId)] : []),
        ),
      )
      .limit(1);
    if (!channel) throw new BadRequestException("Add a phone channel before making calls");
    if (!channel.externalId && !this.vapi.simulated) {
      throw new BadRequestException("This phone channel has no Vapi phone number id");
    }

    const contact = await this.upsertCaller(orgId, input.to, input.name);
    const { agent, org } = await this.agentFor(channel);
    const [conversation] = await this.db
      .insert(conversations)
      .values({ orgId, contactId: contact.id, channelId: channel.id, agentId: agent.id })
      .returning();

    const instructions = buildInstructions({
      org,
      agent,
      channel: "phone",
      contact,
      purpose: input.purpose,
      history: await this.earlierSummaries(contact.id),
    });
    const who = contact.name ? ` ${contact.name.split(" ")[0]}` : "";
    const firstMessage = `Hi${who}, it's ${agent.name} calling from ${org.name}. Is now a good time for a quick chat?`;
    const assistant = this.vapi.buildAssistant({
      agent,
      instructions,
      firstMessage,
      metadata: { orgId, conversationId: conversation.id },
    });

    const result = await this.vapi.createOutboundCall({
      phoneNumberId: channel.externalId ?? "simulated",
      customerNumber: input.to,
      customerName: contact.name,
      assistant,
    });
    await this.db.update(conversations).set({ externalId: result.id }).where(eq(conversations.id, conversation.id));
    const [row] = await this.db
      .insert(calls)
      .values({
        orgId,
        conversationId: conversation.id,
        channelId: channel.id,
        vapiCallId: result.id,
        direction: "outbound",
        fromNumber: channel.address,
        toNumber: input.to,
        purpose: input.purpose,
        status: result.simulated ? "simulated" : "queued",
      })
      .returning();
    this.events.publish(orgId, "call.updated", { id: row.id, status: row.status, direction: "outbound" });
    return { ...row, simulated: result.simulated };
  }

  /* --------------------------------------------------- during and after */

  async runToolCalls(
    call: VapiCall,
    toolCalls: { id: string; function: { name: string; arguments: unknown } }[],
  ) {
    const ctx = await this.contextForCall(call);
    const results = [];
    for (const tc of toolCalls) {
      const args =
        typeof tc.function.arguments === "string"
          ? safeParse(tc.function.arguments)
          : ((tc.function.arguments as Record<string, unknown>) ?? {});
      const r = ctx
        ? await this.tools.execute(tc.function.name, args, ctx)
        : { output: JSON.stringify({ error: "Call not recognised" }) };
      results.push({ name: tc.function.name, toolCallId: tc.id, result: r.output });
    }
    return { results };
  }

  async updateStatus(call: VapiCall, status: string) {
    const patch: Partial<typeof calls.$inferInsert> = { status };
    if (status === "in-progress") patch.startedAt = new Date();
    const [row] = await this.db.update(calls).set(patch).where(eq(calls.vapiCallId, call.id)).returning();
    if (row) this.events.publish(row.orgId, "call.updated", { id: row.id, status });
  }

  async saveEndOfCallReport(call: VapiCall, report: EndOfCallReport) {
    const [row] = await this.db.select().from(calls).where(eq(calls.vapiCallId, call.id));
    if (!row) {
      this.logger.warn(`end-of-call-report for unknown call ${call.id}`);
      return;
    }
    const started = report.startedAt ? new Date(report.startedAt) : row.startedAt;
    const ended = report.endedAt ? new Date(report.endedAt) : new Date();
    const duration =
      report.durationSeconds ?? (started ? Math.max(0, Math.round((ended.getTime() - started.getTime()) / 1000)) : null);

    // Store each spoken turn as a message so calls appear in the unified inbox.
    const turns = (report.artifact?.messages ?? []).filter((m) => m.role === "user" || m.role === "bot" || m.role === "assistant");
    if (turns.length) {
      await this.db.insert(messages).values(
        turns.map((m, i) => ({
          orgId: row.orgId,
          conversationId: row.conversationId,
          direction: (m.role === "user" ? "inbound" : "outbound") as "inbound" | "outbound",
          author: (m.role === "user" ? "contact" : "ai") as "contact" | "ai",
          body: m.message ?? "",
          status: (m.role === "user" ? "received" : "sent") as "received" | "sent",
          metadata: { voice: true, secondsFromStart: m.secondsFromStart ?? null },
          createdAt: new Date((started ?? ended).getTime() + Math.round((m.secondsFromStart ?? i) * 1000)),
        })),
      );
    }

    const transcript = report.artifact?.transcript ?? turns.map((m) => `${m.role}: ${m.message}`).join("\n");
    const summary = report.analysis?.summary || (transcript ? await this.orchestrator.summarize(transcript) : "");
    const recordingUrl = report.artifact?.recording?.mono?.combinedUrl ?? report.artifact?.recordingUrl ?? report.recordingUrl ?? null;

    await this.db
      .update(calls)
      .set({
        status: "ended",
        endedReason: report.endedReason ?? null,
        startedAt: started,
        endedAt: ended,
        durationSeconds: duration,
        transcript,
        summary,
        recordingUrl,
        costUsd: report.cost === undefined ? null : Number(report.cost).toFixed(4),
      })
      .where(eq(calls.id, row.id));

    const [convo] = await this.db.select().from(conversations).where(eq(conversations.id, row.conversationId));
    const stillWithAi = convo?.status === "ai_active";
    await this.db
      .update(conversations)
      .set({
        summary,
        lastMessageAt: ended,
        ...(stillWithAi ? { status: "closed" as const, closedAt: ended } : {}),
      })
      .where(eq(conversations.id, row.conversationId));

    if (duration) await this.usage.record(row.orgId, "voice_seconds", duration, row.id, report.cost);
    this.events.publish(row.orgId, "call.updated", { id: row.id, status: "ended", durationSeconds: duration });
    this.events.publish(row.orgId, "conversation.updated", { id: row.conversationId });
  }

  /* ------------------------------------------------------------ helpers */

  private async findPhoneChannel(call: VapiCall): Promise<Channel | undefined> {
    const ids = [call.phoneNumberId, call.phoneNumber?.id].filter(Boolean) as string[];
    const number = call.phoneNumber?.number;
    const conds = [
      ...ids.map((id) => eq(channels.externalId, id)),
      ...(number ? [eq(channels.address, number)] : []),
    ];
    if (!conds.length) return undefined;
    const [channel] = await this.db
      .select()
      .from(channels)
      .where(and(eq(channels.type, "phone"), eq(channels.enabled, true), or(...conds)))
      .limit(1);
    return channel;
  }

  private async upsertCaller(orgId: string, phone: string, name?: string): Promise<Contact> {
    const [existing] = await this.db
      .select()
      .from(contacts)
      .where(and(eq(contacts.orgId, orgId), eq(contacts.phone, phone)));
    if (existing) {
      if (name && !existing.name) {
        await this.db.update(contacts).set({ name }).where(eq(contacts.id, existing.id));
        existing.name = name;
      }
      return existing;
    }
    const [created] = await this.db.insert(contacts).values({ orgId, phone, name: name ?? null }).returning();
    return created;
  }

  private async agentFor(channel: Channel): Promise<{ agent: Agent; org: typeof organizations.$inferSelect }> {
    const agentId = channel.agentId ?? (await this.conversations.defaultAgentId(channel.orgId));
    const [row] = await this.db
      .select({ agent: agents, org: organizations })
      .from(agents)
      .innerJoin(organizations, eq(organizations.id, agents.orgId))
      .where(eq(agents.id, agentId));
    if (!row) throw new NotFoundException("Agent not found");
    return row;
  }

  private async earlierSummaries(contactId: string) {
    const rows = await this.db
      .select({ summary: conversations.summary })
      .from(conversations)
      .where(eq(conversations.contactId, contactId))
      .orderBy(desc(conversations.lastMessageAt))
      .limit(3);
    return rows.map((r) => r.summary).filter((s): s is string => !!s);
  }

  private async contextForCall(call: VapiCall) {
    const [row] = await this.db
      .select({ orgId: conversations.orgId, conversationId: conversations.id, contactId: conversations.contactId })
      .from(calls)
      .innerJoin(conversations, eq(conversations.id, calls.conversationId))
      .where(eq(calls.vapiCallId, call.id));
    return row;
  }
}

export interface EndOfCallReport {
  endedReason?: string;
  startedAt?: string;
  endedAt?: string;
  durationSeconds?: number;
  cost?: number;
  recordingUrl?: string;
  analysis?: { summary?: string };
  artifact?: {
    transcript?: string;
    recordingUrl?: string;
    recording?: { mono?: { combinedUrl?: string } };
    messages?: { role: string; message?: string; secondsFromStart?: number }[];
  };
}

function safeParse(s: string): Record<string, unknown> {
  try {
    return JSON.parse(s);
  } catch {
    return {};
  }
}
