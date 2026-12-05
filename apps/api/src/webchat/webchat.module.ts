/**
 * Public web chat API used by the embeddable widget (packages/widget).
 *
 * The widget is identified by its public key (channels.address) and each
 * browser by a random visitorId kept in localStorage. No login: anyone on
 * the customer's website can chat, so input is limited and rate limited.
 */
import {
  Body,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Inject,
  Module,
  NotFoundException,
  Param,
  Post,
  Query,
} from "@nestjs/common";
import { IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from "class-validator";
import { randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { Public } from "../auth/auth.guard.js";
import { DB, type Database } from "../db/db.module.js";
import { agents, channels, contacts, conversations, organizations } from "../db/schema.js";
import { ConversationsModule } from "../conversations/conversations.module.js";
import { ConversationsService } from "../conversations/conversations.service.js";

class SessionDto {
  @IsOptional() @IsUUID() visitorId?: string;
}

class MessageDto {
  @IsUUID() visitorId: string;
  @IsString() @MinLength(1) @MaxLength(1000) text: string;
  /** "voice": the reply will be read aloud, so use the spoken (phone) style. */
  @IsOptional() @IsIn(["voice"]) mode?: "voice";
}

const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 20;

@Public()
@Controller("public/webchat/:key")
class WebchatController {
  private readonly hits = new Map<string, { n: number; reset: number }>();

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly conversations: ConversationsService,
  ) {}

  /** Widget start-up: returns branding and a visitor id. */
  @Post("sessions")
  async session(@Param("key") key: string, @Body() dto: SessionDto) {
    const channel = await this.channel(key);
    const [row] = await this.db
      .select({ orgName: organizations.name, agentName: agents.name, greeting: agents.greeting })
      .from(organizations)
      .leftJoin(agents, eq(agents.id, channel.agentId!))
      .where(eq(organizations.id, channel.orgId));
    return {
      visitorId: dto.visitorId ?? randomUUID(),
      orgName: row?.orgName,
      agentName: row?.agentName ?? "Assistant",
      greeting: row?.greeting ?? "Hi! How can I help?",
    };
  }

  @Post("messages")
  async send(@Param("key") key: string, @Body() dto: MessageDto) {
    this.rateLimit(`${key}:${dto.visitorId}`);
    const channel = await this.channel(key);
    const result = await this.conversations.handleInbound({
      channel,
      from: dto.visitorId,
      body: dto.text,
      style: dto.mode === "voice" ? "phone" : undefined,
    });
    return {
      conversationStatus: result.conversation.status,
      reply: result.reply ? { id: result.reply.id, author: "ai", body: result.reply.body, createdAt: result.reply.createdAt } : null,
    };
  }

  /** Polled by the widget for replies from human team members. */
  @Get("messages")
  async poll(@Param("key") key: string, @Query("visitorId") visitorId: string, @Query("after") after?: string) {
    const channel = await this.channel(key);
    if (!/^[0-9a-f-]{36}$/i.test(visitorId ?? "")) return { messages: [] };
    const [convo] = await this.db
      .select({ id: conversations.id, status: conversations.status })
      .from(conversations)
      .innerJoin(contacts, eq(contacts.id, conversations.contactId))
      .where(and(eq(conversations.channelId, channel.id), eq(contacts.webchatVisitorId, visitorId)))
      .orderBy(desc(conversations.lastMessageAt))
      .limit(1);
    if (!convo) return { messages: [] };
    const afterDate = after && !Number.isNaN(Date.parse(after)) ? new Date(after) : undefined;
    return { conversationStatus: convo.status, messages: await this.conversations.messagesSince(convo.id, afterDate) };
  }

  private async channel(key: string) {
    const [channel] = await this.db
      .select()
      .from(channels)
      .where(and(eq(channels.type, "webchat"), eq(channels.address, key), eq(channels.enabled, true)));
    if (!channel) throw new NotFoundException("Chat widget not found");
    return channel;
  }

  private rateLimit(id: string) {
    const now = Date.now();
    const e = this.hits.get(id);
    if (!e || e.reset < now) {
      this.hits.set(id, { n: 1, reset: now + WINDOW_MS });
      return;
    }
    if (++e.n > MAX_PER_WINDOW) {
      throw new HttpException("Too many messages, please wait a moment.", HttpStatus.TOO_MANY_REQUESTS);
    }
  }
}

@Module({ imports: [ConversationsModule], controllers: [WebchatController] })
export class WebchatModule {}
