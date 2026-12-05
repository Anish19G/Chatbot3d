/**
 * Executes the AI's tool calls against the database. Used by both the text
 * orchestrator and the Vapi voice webhook, so a booking made on a call and
 * one made over WhatsApp land in the same place.
 */
import { Inject, Injectable, Logger } from "@nestjs/common";
import { eq } from "drizzle-orm";
import { DB, type Database } from "../db/db.module.js";
import { actionItems, contacts, conversations } from "../db/schema.js";
import { KnowledgeService } from "../knowledge/knowledge.service.js";
import { EventsService } from "../events/events.service.js";

export interface ToolContext {
  orgId: string;
  conversationId: string;
  contactId: string;
}

export interface ToolResult {
  /** JSON string returned to the model. */
  output: string;
  /** Set when the tool asked for a human. */
  handoverReason?: string;
}

@Injectable()
export class ToolsService {
  private readonly logger = new Logger(ToolsService.name);

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly knowledge: KnowledgeService,
    private readonly events: EventsService,
  ) {}

  async execute(name: string, args: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> {
    try {
      switch (name) {
        case "search_knowledge": {
          const hits = await this.knowledge.search(ctx.orgId, String(args.query ?? ""));
          return {
            output: JSON.stringify({
              results: hits.map((h) => ({ source: h.title, content: h.content })),
              note: hits.length ? undefined : "No matching information. Do not guess.",
            }),
          };
        }
        case "create_booking_request":
        case "request_callback": {
          const type = name === "create_booking_request" ? "booking_request" : "callback";
          const [item] = await this.db
            .insert(actionItems)
            .values({ orgId: ctx.orgId, conversationId: ctx.conversationId, contactId: ctx.contactId, type, payload: args })
            .returning();
          if (typeof args.name === "string" && args.name.trim()) await this.saveName(ctx, args.name);
          this.events.publish(ctx.orgId, "action.created", { id: item.id, type, conversationId: ctx.conversationId });
          return { output: JSON.stringify({ ok: true, reference: item.id.slice(0, 8), status: "pending_confirmation" }) };
        }
        case "save_contact_details": {
          const patch: { name?: string; email?: string } = {};
          if (typeof args.name === "string" && args.name.trim()) patch.name = args.name.trim();
          if (typeof args.email === "string" && /\S+@\S+\.\S+/.test(args.email)) patch.email = args.email.trim();
          if (Object.keys(patch).length) {
            await this.db.update(contacts).set(patch).where(eq(contacts.id, ctx.contactId));
          }
          return { output: JSON.stringify({ ok: true }) };
        }
        case "handover_to_human": {
          const reason = String(args.reason ?? "Customer needs a person");
          await this.db.insert(actionItems).values({
            orgId: ctx.orgId,
            conversationId: ctx.conversationId,
            contactId: ctx.contactId,
            type: "handover",
            payload: args,
          });
          await this.db
            .update(conversations)
            .set({ status: "handover", handoverReason: reason })
            .where(eq(conversations.id, ctx.conversationId));
          this.events.publish(ctx.orgId, "conversation.updated", { id: ctx.conversationId, status: "handover" });
          return { output: JSON.stringify({ ok: true, message: "A team member has been notified." }), handoverReason: reason };
        }
        default:
          return { output: JSON.stringify({ error: `Unknown tool ${name}` }) };
      }
    } catch (err) {
      this.logger.error(`Tool ${name} failed: ${(err as Error).message}`);
      return { output: JSON.stringify({ error: "The tool failed. Apologise and offer to pass this to the team." }) };
    }
  }

  private async saveName(ctx: ToolContext, name: string) {
    const [c] = await this.db.select({ name: contacts.name }).from(contacts).where(eq(contacts.id, ctx.contactId));
    if (c && !c.name) await this.db.update(contacts).set({ name: name.trim() }).where(eq(contacts.id, ctx.contactId));
  }
}
