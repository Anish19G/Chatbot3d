/**
 * AI agent settings: persona, greeting, voice, model and handover rules.
 */
import { Body, Controller, Get, Inject, Module, NotFoundException, Param, ParseUUIDPipe, Patch } from "@nestjs/common";
import { IsIn, IsObject, IsOptional, IsString, Matches, MaxLength, MinLength, ValidateIf } from "class-validator";
import { and, asc, eq } from "drizzle-orm";
import { CurrentUser, Roles, type AuthUser } from "../auth/auth.guard.js";
import { DB, type Database } from "../db/db.module.js";
import { agents, type BusinessHours, type NotifyOn } from "../db/schema.js";

class UpdateAgentDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(40) name?: string;
  @IsOptional() @IsString() @MinLength(10) @MaxLength(20_000) instructions?: string;
  @IsOptional() @IsString() @MinLength(5) @MaxLength(400) greeting?: string;
  @IsOptional() @IsString() @MaxLength(10) language?: string;
  @IsOptional() @IsString() @MaxLength(40) voiceProvider?: string;
  @IsOptional() @IsString() @MaxLength(80) voiceId?: string;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(60) model?: string | null;
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @Matches(/^\+[1-9]\d{7,14}$/, { message: "transferPhone must be E.164" })
  transferPhone?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(4000) handoverRules?: string | null;
  @IsOptional() @IsObject() businessHours?: BusinessHours;
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @Matches(/^\+[1-9]\d{7,14}$/, { message: "notifyPhone must be E.164, e.g. +61412345678" })
  notifyPhone?: string | null;
  @IsOptional() @IsIn(["sms", "whatsapp"]) notifyVia?: "sms" | "whatsapp";
  @IsOptional() @IsObject() notifyOn?: NotifyOn;
}

@Controller("api/agents")
class AgentsController {
  constructor(@Inject(DB) private readonly db: Database) {}

  @Get()
  list(@CurrentUser() u: AuthUser) {
    return this.db.select().from(agents).where(eq(agents.orgId, u.orgId)).orderBy(asc(agents.createdAt));
  }

  @Get(":id")
  async get(@CurrentUser() u: AuthUser, @Param("id", ParseUUIDPipe) id: string) {
    const [agent] = await this.db.select().from(agents).where(and(eq(agents.orgId, u.orgId), eq(agents.id, id)));
    if (!agent) throw new NotFoundException("Agent not found");
    return agent;
  }

  @Roles("owner", "admin")
  @Patch(":id")
  async update(@CurrentUser() u: AuthUser, @Param("id", ParseUUIDPipe) id: string, @Body() dto: UpdateAgentDto) {
    const [agent] = await this.db
      .update(agents)
      .set(dto)
      .where(and(eq(agents.orgId, u.orgId), eq(agents.id, id)))
      .returning();
    if (!agent) throw new NotFoundException("Agent not found");
    return agent;
  }
}

@Module({ controllers: [AgentsController] })
export class AgentsModule {}
