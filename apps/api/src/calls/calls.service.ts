/**
 * Voice calls (Vapi).
 *
 * Inbound:  Vapi -> assistant-request -> we create contact/conversation/call
 *           rows and answer with an assistant built from the tenant's agent.
 * During:   Vapi -> tool-calls -> ToolsService (same tools as text channels).
 * After:    Vapi -> end-of-call-report -> transcript, summary, recording, cost.
 * Outbound: dashboard -> startOutbound() -> Vapi POST /call.
 */
import { BadRequestException, Inject, Injectable, Logger, NotFoundException, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { and, desc, eq, gt, isNull, isNotNull, notInArray, or } from "drizzle-orm";
import { DB, type Database } from "../db/db.module.js";
import { ENV, type Env } from "../config/env.js";
import {
  agents,
  calls,
  channels,
  contacts,
  conversations,
  messages,
  organizations,
  webhookEvents,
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
  assistant?: { metadata?: Record<string, string> };
  assistantId?: string;
}

@Injectable()
export class CallsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CallsService.name);
  private syncTimer?: NodeJS.Timeout;

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    private readonly vapi: VapiService,
    private readonly tools: ToolsService,
    private readonly orchestrator: OrchestratorService,
    private readonly conversations: ConversationsService,
    private readonly events: EventsService,
    private readonly usage: UsageService,
  ) {}

  /**
   * Backup for the end-of-call webhook: every 30s, ask Vapi about calls that
   * still look unfinished and save the ones that have ended. Needed when
   * Vapi can't reach this API (e.g. running on localhost without a tunnel),
   * and harmless otherwise: each report is saved only once.
   */
  onModuleInit() {
    if (this.vapi.simulated || this.env.nodeEnv === "test") return;
    this.syncTimer = setInterval(() => void this.syncUnfinishedCalls().catch((e) => this.logger.warn(`Vapi sync: ${e.message}`)), 30_000);
    this.syncTimer.unref();
  }

  onModuleDestroy() {
    if (this.syncTimer) clearInterval(this.syncTimer);
  }

  async syncUnfinishedCalls() {
    const open = await this.db
      .select({ vapiCallId: calls.vapiCallId })
      .from(calls)
      .where(
        and(
          isNotNull(calls.vapiCallId),
          notInArray(calls.status, ["ended", "simulated"]),
          gt(calls.createdAt, new Date(Date.now() - 2 * 86_400_000)),
        ),
      )
      .limit(20);
    for (const { vapiCallId } of open) {
      if (!vapiCallId || /^(sim-|demo-)/.test(vapiCallId)) continue;
      const remote = await this.vapi.getCall(vapiCallId);
      if (!remote || remote.status !== "ended") continue;
      // Same dedupe key as the webhook, so a late webhook isn't saved twice.
      const first = await this.db
        .insert(webhookEvents)
        .values({ provider: "vapi", eventType: "end-of-call-report", externalId: `${vapiCallId}:eocr`, payload: { callId: vapiCallId, via: "sync" } })
        .onConflictDoNothing()
        .returning({ id: webhookEvents.id });
      if (!first.length) continue;
      const r = remote as EndOfCallReport & { messages?: unknown; transcript?: string; recordingUrl?: string };
      await this.saveEndOfCallReport(remote as unknown as VapiCall, {
        endedReason: r.endedReason,
        startedAt: r.startedAt,
        endedAt: r.endedAt,
        cost: r.cost,
        analysis: r.analysis,
        recordingUrl: r.recordingUrl,
        artifact: r.artifact ?? { transcript: r.transcript, messages: r.messages as NonNullable<EndOfCallReport["artifact"]>["messages"] },
      });
      this.logger.log(`Saved ended call ${vapiCallId} from Vapi (webhook not received).`);
    }
  }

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

  /* -------------------------------------------------- browser voice test */

  /**
   * Prepares a voice test from the dashboard: the browser starts the call with
   * Vapi's Web SDK using this assistant, then attaches Vapi's call id. Needs
   * no phone number; tools and the end-of-call report reach us by webhook.
   */
  async startWebTest(orgId: string) {
    if (!this.env.vapi.publicKey || !this.env.vapi.apiKey) {
      throw new BadRequestException("Add VAPI_API_KEY and VAPI_PUBLIC_KEY to apps/api/.env, then restart the API.");
    }
    const [channel] = await this.db
      .select()
      .from(channels)
      .where(and(eq(channels.orgId, orgId), eq(channels.enabled, true), or(eq(channels.type, "phone"), eq(channels.type, "webchat"))))
      .orderBy(desc(eq(channels.type, "phone")))
      .limit(1);
    if (!channel) throw new BadRequestException("Add a phone or website chat channel first");

    const TEST_NAME = "Voice test (browser)";
    let [contact] = await this.db
      .select()
      .from(contacts)
      .where(and(eq(contacts.orgId, orgId), eq(contacts.name, TEST_NAME)));
    if (!contact) [contact] = await this.db.insert(contacts).values({ orgId, name: TEST_NAME }).returning();

    const { agent, org } = await this.agentFor(channel);
    const [conversation] = await this.db
      .insert(conversations)
      .values({ orgId, contactId: contact.id, channelId: channel.id, agentId: agent.id })
      .returning();
    const [row] = await this.db
      .insert(calls)
      .values({ orgId, conversationId: conversation.id, channelId: channel.id, direction: "inbound", purpose: "Browser voice test", status: "queued" })
      .returning();

    // The test caller is anonymous: no contact details or history in the prompt.
    const instructions = buildInstructions({ org, agent, channel: "phone", contact: { ...contact, name: null }, history: [] });
    const assistant = this.vapi.buildAssistant({
      agent,
      instructions,
      firstMessage: agent.greeting,
      metadata: { orgId, conversationId: conversation.id, callRowId: row.id },
    });
    // Saved on Vapi rather than sent to the browser, so the webhook secret
    // never leaves the server. Deleted again when the call ends.
    const assistantId = await this.vapi.createAssistant({ ...assistant, name: `Aura web test ${row.id.slice(0, 8)}` });
    return { callId: row.id, publicKey: this.env.vapi.publicKey, assistantId };
  }

  /** Links the browser call's Vapi id to the call row made by startWebTest(). */
  async attachWebTest(orgId: string, callRowId: string, vapiCallId: string) {
    const [row] = await this.db
      .update(calls)
      .set({ vapiCallId, status: "in-progress", startedAt: new Date() })
      .where(and(eq(calls.orgId, orgId), eq(calls.id, callRowId), isNull(calls.vapiCallId)))
      .returning();
    if (!row) throw new NotFoundException("Test call not found or already linked");
    this.events.publish(orgId, "call.updated", { id: row.id, status: row.status, direction: "inbound" });
    return { ok: true };
  }

  /**
   * A webhook can arrive before the browser attaches the call id. Web test
   * assistants carry callRowId in metadata, so link the row here as well.
   */
  private async claimWebCall(call: VapiCall) {
    const callRowId = call.assistant?.metadata?.callRowId ?? call.metadata?.callRowId;
    if (!callRowId || !/^[0-9a-f-]{36}$/i.test(callRowId)) return;
    await this.db
      .update(calls)
      .set({ vapiCallId: call.id })
      .where(and(eq(calls.id, callRowId), isNull(calls.vapiCallId)));
  }

  /* --------------------------------------------------- during and after */

  async runToolCalls(
    call: VapiCall,
    toolCalls: { id: string; function: { name: string; arguments: unknown } }[],
  ) {
    await this.claimWebCall(call);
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
    await this.claimWebCall(call);
    const [row] = await this.db.update(calls).set(patch).where(eq(calls.vapiCallId, call.id)).returning();
    if (row) this.events.publish(row.orgId, "call.updated", { id: row.id, status });
  }

  async saveEndOfCallReport(call: VapiCall, report: EndOfCallReport) {
    await this.claimWebCall(call);
    const [row] = await this.db.select().from(calls).where(eq(calls.vapiCallId, call.id));
    if (!row) {
      this.logger.warn(`end-of-call-report for unknown call ${call.id}`);
      return;
    }
    // Browser test assistants are single-use.
    if (row.purpose === "Browser voice test" && call.assistantId) await this.vapi.deleteAssistant(call.assistantId);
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
