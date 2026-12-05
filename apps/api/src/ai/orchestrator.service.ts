/**
 * Orchestrator — produces the AI's next reply in a text conversation
 * (SMS, WhatsApp, web chat). Voice calls use Vapi, which calls the same
 * tools through the Vapi webhook.
 *
 *   load context (agent, org, contact, recent messages, earlier summaries)
 *     -> build instructions for this channel
 *     -> model step -> run tool calls -> model step ... (max MAX_STEPS)
 *     -> final text (+ handover flag, token usage)
 */
import { Inject, Injectable, Logger } from "@nestjs/common";
import { and, desc, eq, isNotNull, ne } from "drizzle-orm";
import { DB, type Database } from "../db/db.module.js";
import { agents, channels, contacts, conversations, messages, organizations } from "../db/schema.js";
import { LLM_PROVIDER, type ChatTurn, type LlmProvider, type LlmRequest } from "./llm.types.js";
import { TOOL_DEFINITIONS } from "./tools.js";
import { ToolsService } from "./tools.service.js";
import { buildInstructions, type ChannelKind } from "./prompt.js";

const MAX_STEPS = 4;
const HISTORY_LIMIT = 20;

export interface AiReply {
  text: string;
  handoverReason?: string;
  tokens: number;
  toolsUsed: string[];
}

const FALLBACK_TEXT = "Sorry, I'm having a little trouble right now. I've let the team know and someone will get back to you shortly.";

@Injectable()
export class OrchestratorService {
  private readonly logger = new Logger(OrchestratorService.name);

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(LLM_PROVIDER) private readonly llm: LlmProvider,
    private readonly tools: ToolsService,
  ) {}

  /** `style` overrides the channel's reply style, e.g. "phone" for spoken web chat. */
  async reply(conversationId: string, opts: { style?: ChannelKind } = {}): Promise<AiReply> {
    const ctx = await this.loadContext(conversationId);
    const request: LlmRequest = {
      model: ctx.agent.model ?? undefined,
      instructions: buildInstructions({
        org: ctx.org,
        agent: ctx.agent,
        channel: opts.style ?? (ctx.channel.type as ChannelKind),
        contact: ctx.contact,
        history: ctx.earlierSummaries,
      }),
      history: ctx.history,
      tools: TOOL_DEFINITIONS,
    };

    let tokens = 0;
    let handoverReason: string | undefined;
    const toolsUsed: string[] = [];

    try {
      let step = await this.llm.start(request);
      tokens += step.tokens;
      for (let i = 0; i < MAX_STEPS && step.toolCalls.length; i++) {
        const results = [];
        for (const call of step.toolCalls) {
          toolsUsed.push(call.name);
          const r = await this.tools.execute(call.name, call.arguments, {
            orgId: ctx.org.id,
            conversationId,
            contactId: ctx.contact.id,
          });
          if (r.handoverReason) handoverReason = r.handoverReason;
          results.push({ callId: call.callId, output: r.output });
        }
        step = await this.llm.continue(request, step, results);
        tokens += step.tokens;
      }
      const text = step.text || (handoverReason ? "I'm passing you to a member of our team now." : FALLBACK_TEXT);
      return { text, handoverReason, tokens, toolsUsed };
    } catch (err) {
      this.logger.error(`AI reply failed for ${conversationId}: ${(err as Error).message}`);
      const r = await this.tools.execute(
        "handover_to_human",
        { reason: "The AI could not generate a reply (provider error).", urgency: "high" },
        { orgId: ctx.org.id, conversationId, contactId: ctx.contact.id },
      );
      return { text: FALLBACK_TEXT, handoverReason: r.handoverReason, tokens, toolsUsed };
    }
  }

  /** Short summary used for handovers, call reports and cross-channel memory. */
  async summarize(transcript: string): Promise<string> {
    try {
      return await this.llm.complete(
        "Summarise this customer service conversation for a busy team member in 1-2 sentences: who, what they wanted, and what is still outstanding. Plain text.",
        transcript.slice(-12_000),
      );
    } catch (err) {
      this.logger.warn(`Summary failed: ${(err as Error).message}`);
      return "";
    }
  }

  private async loadContext(conversationId: string) {
    const [row] = await this.db
      .select({ conversation: conversations, org: organizations, contact: contacts, channel: channels, agent: agents })
      .from(conversations)
      .innerJoin(organizations, eq(organizations.id, conversations.orgId))
      .innerJoin(contacts, eq(contacts.id, conversations.contactId))
      .innerJoin(channels, eq(channels.id, conversations.channelId))
      .innerJoin(agents, eq(agents.id, conversations.agentId))
      .where(eq(conversations.id, conversationId));
    if (!row) throw new Error(`Conversation ${conversationId} not found or has no agent`);

    const recent = await this.db
      .select({ author: messages.author, body: messages.body })
      .from(messages)
      .where(eq(messages.conversationId, conversationId))
      .orderBy(desc(messages.createdAt))
      .limit(HISTORY_LIMIT);

    const history: ChatTurn[] = recent
      .reverse()
      .filter((m) => m.author !== "system")
      .map((m) => ({ role: m.author === "contact" ? "user" : "assistant", content: m.body }));

    // Omnichannel memory: summaries from this contact's other conversations.
    const earlier = await this.db
      .select({ summary: conversations.summary })
      .from(conversations)
      .where(
        and(
          eq(conversations.contactId, row.contact.id),
          ne(conversations.id, conversationId),
          isNotNull(conversations.summary),
        ),
      )
      .orderBy(desc(conversations.lastMessageAt))
      .limit(3);

    return { ...row, history, earlierSummaries: earlier.map((e) => e.summary!).filter(Boolean) };
  }
}
