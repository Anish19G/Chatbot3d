/**
 * Overview metrics for the dashboard home page (last N days).
 */
import { Controller, Get, Inject, Module, Query } from "@nestjs/common";
import { and, count, eq, gte, sql, sum } from "drizzle-orm";
import { CurrentUser, type AuthUser } from "../auth/auth.guard.js";
import { DB, type Database } from "../db/db.module.js";
import { actionItems, calls, channels, conversations, messages } from "../db/schema.js";

@Controller("api/analytics")
class AnalyticsController {
  constructor(@Inject(DB) private readonly db: Database) {}

  @Get("overview")
  async overview(@CurrentUser() u: AuthUser, @Query("days") daysRaw?: string) {
    const days = Math.min(Math.max(Number(daysRaw) || 30, 1), 365);
    const since = new Date(Date.now() - days * 86_400_000);
    const org = u.orgId;

    const byChannel = await this.db
      .select({ channel: channels.type, conversations: count() })
      .from(conversations)
      .innerJoin(channels, eq(channels.id, conversations.channelId))
      .where(and(eq(conversations.orgId, org), gte(conversations.createdAt, since)))
      .groupBy(channels.type);

    const [status] = await this.db
      .select({
        total: count(),
        handedOver: sql<number>`count(*) filter (where ${conversations.handoverReason} is not null or ${conversations.status} in ('handover','human_active'))`,
        open: sql<number>`count(*) filter (where ${conversations.status} <> 'closed')`,
        waitingForHuman: sql<number>`count(*) filter (where ${conversations.status} = 'handover')`,
      })
      .from(conversations)
      .where(and(eq(conversations.orgId, org), gte(conversations.createdAt, since)));

    const [msg] = await this.db
      .select({
        total: count(),
        aiReplies: sql<number>`count(*) filter (where ${messages.author} = 'ai')`,
        humanReplies: sql<number>`count(*) filter (where ${messages.author} = 'human')`,
      })
      .from(messages)
      .where(and(eq(messages.orgId, org), gte(messages.createdAt, since)));

    const [voice] = await this.db
      .select({ calls: count(), seconds: sum(calls.durationSeconds), cost: sum(calls.costUsd) })
      .from(calls)
      .where(and(eq(calls.orgId, org), gte(calls.createdAt, since)));

    const [actions] = await this.db
      .select({
        open: sql<number>`count(*) filter (where ${actionItems.status} = 'open')`,
        bookings: sql<number>`count(*) filter (where ${actionItems.type} = 'booking_request')`,
      })
      .from(actionItems)
      .where(and(eq(actionItems.orgId, org), gte(actionItems.createdAt, since)));

    const daily = await this.db.execute<{ day: string; conversations: number }>(sql`
      select to_char(d::date, 'YYYY-MM-DD') as day, count(c.id)::int as conversations
      from generate_series((${since}::timestamptz)::date, now()::date, interval '1 day') d
      left join ${conversations} c on c.org_id = ${org} and c.created_at::date = d::date
      group by d order by d`);

    const total = Number(status.total);
    const handed = Number(status.handedOver);
    return {
      days,
      conversations: {
        total,
        open: Number(status.open),
        waitingForHuman: Number(status.waitingForHuman),
        resolvedByAiRate: total ? Math.round(((total - handed) / total) * 100) : null,
        byChannel: byChannel.map((r) => ({ channel: r.channel, count: Number(r.conversations) })),
        daily: daily.rows.map((r) => ({ day: r.day, count: Number(r.conversations) })),
      },
      messages: { total: Number(msg.total), ai: Number(msg.aiReplies), human: Number(msg.humanReplies) },
      voice: {
        calls: Number(voice.calls),
        minutes: Math.round(Number(voice.seconds ?? 0) / 60),
        costUsd: Number(voice.cost ?? 0),
      },
      actions: { open: Number(actions.open), bookings: Number(actions.bookings) },
    };
  }
}

@Module({ controllers: [AnalyticsController] })
export class AnalyticsModule {}
