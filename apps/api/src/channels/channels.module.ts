/**
 * Channels connect a phone number / WhatsApp sender / web chat widget to a
 * tenant and its AI agent. Inbound webhooks look channels up by address.
 */
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Inject,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from "@nestjs/common";
import { IsBoolean, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from "class-validator";
import { and, asc, eq } from "drizzle-orm";
import { CurrentUser, Roles, type AuthUser } from "../auth/auth.guard.js";
import { DB, type Database } from "../db/db.module.js";
import { channels } from "../db/schema.js";
import { ENV, type Env } from "../config/env.js";
import { newWidgetKey } from "../auth/auth.service.js";

class CreateChannelDto {
  @IsIn(["phone", "sms", "whatsapp", "webchat"]) type: "phone" | "sms" | "whatsapp" | "webchat";
  @IsString() @MinLength(2) @MaxLength(80) name: string;
  /** E.164 number; omitted for web chat (a widget key is generated). */
  @IsOptional() @IsString() address?: string;
  /** Vapi phoneNumberId for phone channels. */
  @IsOptional() @IsString() @MaxLength(100) externalId?: string;
  @IsOptional() @IsUUID() agentId?: string;
}

class UpdateChannelDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(80) name?: string;
  @IsOptional() @IsBoolean() enabled?: boolean;
  @IsOptional() @IsString() @MaxLength(100) externalId?: string;
  @IsOptional() @IsUUID() agentId?: string;
}

@Controller("api/channels")
class ChannelsController {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Get()
  async list(@CurrentUser() u: AuthUser) {
    const rows = await this.db.select().from(channels).where(eq(channels.orgId, u.orgId)).orderBy(asc(channels.createdAt));
    return rows.map((c) => ({ ...c, setup: this.setupInfo(c) }));
  }

  @Roles("owner", "admin")
  @Post()
  async create(@CurrentUser() u: AuthUser, @Body() dto: CreateChannelDto) {
    let address = dto.address?.replace(/[\s()-]/g, "");
    if (dto.type === "webchat") address = newWidgetKey();
    else if (!address || !/^\+[1-9]\d{7,14}$/.test(address)) {
      throw new BadRequestException("A phone number in E.164 format is required, e.g. +61412345678");
    }
    try {
      const [row] = await this.db
        .insert(channels)
        .values({
          orgId: u.orgId,
          type: dto.type,
          name: dto.name,
          address: address!,
          provider: dto.type === "webchat" ? "internal" : dto.type === "phone" ? "vapi" : "twilio",
          externalId: dto.externalId,
          agentId: dto.agentId,
        })
        .returning();
      return { ...row, setup: this.setupInfo(row) };
    } catch (err) {
      if ((err as { cause?: { code?: string } }).cause?.code === "23505" || (err as { code?: string }).code === "23505") {
        throw new ConflictException("This number is already connected to an account");
      }
      throw err;
    }
  }

  @Roles("owner", "admin")
  @Patch(":id")
  async update(@CurrentUser() u: AuthUser, @Param("id", ParseUUIDPipe) id: string, @Body() dto: UpdateChannelDto) {
    const [row] = await this.db
      .update(channels)
      .set(dto)
      .where(and(eq(channels.orgId, u.orgId), eq(channels.id, id)))
      .returning();
    if (!row) throw new NotFoundException("Channel not found");
    return row;
  }

  @Roles("owner", "admin")
  @Delete(":id")
  async remove(@CurrentUser() u: AuthUser, @Param("id", ParseUUIDPipe) id: string) {
    await this.db.delete(channels).where(and(eq(channels.orgId, u.orgId), eq(channels.id, id)));
    return { ok: true };
  }

  /** What the customer must configure at Twilio / Vapi / on their website. */
  private setupInfo(c: typeof channels.$inferSelect) {
    const api = this.env.publicApiUrl;
    switch (c.type) {
      case "sms":
      case "whatsapp":
        return {
          webhookUrl: `${api}/webhooks/twilio/messages`,
          statusCallbackUrl: `${api}/webhooks/twilio/status`,
          instructions:
            c.type === "sms"
              ? "In Twilio Console > Phone Numbers > this number > Messaging, set 'A message comes in' to the webhook URL (HTTP POST)."
              : "In Twilio Console > Messaging > WhatsApp senders > this sender, set the incoming message webhook to the URL (HTTP POST).",
        };
      case "phone":
        return {
          serverUrl: `${api}/webhooks/vapi`,
          instructions:
            "Import this Twilio number into Vapi (Phone Numbers > Import), leave its assistant empty, set its Server URL to the URL above, and paste Vapi's phone number id here.",
        };
      case "webchat":
        return {
          embedSnippet: `<script src="${api}/widget.js" data-aura-key="${c.address}" async></script>`,
          instructions: "Paste this snippet before </body> on every page of your website.",
        };
    }
  }
}

@Module({ controllers: [ChannelsController] })
export class ChannelsModule {}
