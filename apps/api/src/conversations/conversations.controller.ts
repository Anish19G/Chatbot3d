import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Sse,
} from "@nestjs/common";
import { IsIn, IsString, MaxLength, MinLength } from "class-validator";
import { and, desc, eq } from "drizzle-orm";
import { CurrentUser, type AuthUser } from "../auth/auth.guard.js";
import { DB, type Database } from "../db/db.module.js";
import { actionItems, contacts } from "../db/schema.js";
import { EventsService } from "../events/events.service.js";
import { ConversationsService } from "./conversations.service.js";

class ReplyDto {
  @IsString() @MinLength(1) @MaxLength(1600) body: string;
}

class StatusDto {
  @IsIn(["ai_active", "human_active", "closed"]) status: "ai_active" | "human_active" | "closed";
}

class ActionStatusDto {
  @IsIn(["open", "done", "cancelled"]) status: "open" | "done" | "cancelled";
}

@Controller("api/conversations")
export class ConversationsController {
  constructor(private readonly conversations: ConversationsService) {}

  @Get()
  list(
    @CurrentUser() u: AuthUser,
    @Query("status") status?: string,
    @Query("channel") channel?: string,
    @Query("limit") limit?: string,
  ) {
    return this.conversations.list(u.orgId, { status, channel, limit: limit ? Number(limit) : undefined });
  }

  @Get(":id")
  get(@CurrentUser() u: AuthUser, @Param("id", ParseUUIDPipe) id: string) {
    return this.conversations.get(u.orgId, id);
  }

  /** A team member replies; this also takes the conversation over from the AI. */
  @Post(":id/messages")
  reply(@CurrentUser() u: AuthUser, @Param("id", ParseUUIDPipe) id: string, @Body() dto: ReplyDto) {
    return this.conversations.humanReply(u.orgId, id, u.sub, dto.body);
  }

  @Post(":id/status")
  setStatus(@CurrentUser() u: AuthUser, @Param("id", ParseUUIDPipe) id: string, @Body() dto: StatusDto) {
    return this.conversations.setStatus(u.orgId, id, dto.status, u.sub);
  }
}

/** Booking requests, callbacks and handovers created by the AI. */
@Controller("api/actions")
export class ActionsController {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly events: EventsService,
  ) {}

  @Get()
  list(@CurrentUser() u: AuthUser, @Query("status") status?: "open" | "done" | "cancelled") {
    return this.db
      .select({
        id: actionItems.id,
        type: actionItems.type,
        status: actionItems.status,
        payload: actionItems.payload,
        conversationId: actionItems.conversationId,
        createdAt: actionItems.createdAt,
        contact: { id: contacts.id, name: contacts.name, phone: contacts.phone },
      })
      .from(actionItems)
      .leftJoin(contacts, eq(contacts.id, actionItems.contactId))
      .where(and(eq(actionItems.orgId, u.orgId), ...(status ? [eq(actionItems.status, status)] : [])))
      .orderBy(desc(actionItems.createdAt))
      .limit(200);
  }

  @Patch(":id")
  async update(@CurrentUser() u: AuthUser, @Param("id", ParseUUIDPipe) id: string, @Body() dto: ActionStatusDto) {
    const [row] = await this.db
      .update(actionItems)
      .set({ status: dto.status, resolvedAt: dto.status === "open" ? null : new Date() })
      .where(and(eq(actionItems.orgId, u.orgId), eq(actionItems.id, id)))
      .returning();
    if (row) this.events.publish(u.orgId, "action.created", { id, status: dto.status });
    return row ?? { error: "not_found" };
  }
}

/** Live updates for the dashboard (Server-Sent Events). */
@Controller("api/events")
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Sse()
  stream(@CurrentUser() u: AuthUser) {
    return this.events.streamFor(u.orgId);
  }
}
