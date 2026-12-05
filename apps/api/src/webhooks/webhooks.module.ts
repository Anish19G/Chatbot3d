/**
 * Inbound webhooks from Twilio (SMS, WhatsApp, delivery receipts) and Vapi
 * (voice). Both are authenticated, logged to webhook_events for idempotency,
 * and acknowledged quickly so the provider does not retry or time out.
 */
import {
  Body,
  Controller,
  ForbiddenException,
  Headers,
  HttpCode,
  Inject,
  Logger,
  Module,
  Post,
  Req,
  Res,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { and, eq } from "drizzle-orm";
import { Public } from "../auth/auth.guard.js";
import { DB, type Database } from "../db/db.module.js";
import { channels, webhookEvents } from "../db/schema.js";
import { TwilioService } from "../integrations/twilio.service.js";
import { VapiService } from "../integrations/vapi.service.js";
import { ConversationsModule } from "../conversations/conversations.module.js";
import { ConversationsService } from "../conversations/conversations.service.js";
import { CallsModule } from "../calls/calls.module.js";
import { CallsService, type EndOfCallReport, type VapiCall } from "../calls/calls.service.js";

const EMPTY_TWIML = '<?xml version="1.0" encoding="UTF-8"?><Response></Response>';

@Public()
@Controller("webhooks")
class WebhooksController {
  private readonly logger = new Logger("Webhooks");

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly twilio: TwilioService,
    private readonly vapi: VapiService,
    private readonly conversations: ConversationsService,
    private readonly calls: CallsService,
  ) {}

  /* ----------------------------------------------------------- Twilio */

  /**
   * Incoming SMS or WhatsApp message. We reply with empty TwiML at once and
   * send the AI's answer through the REST API when it is ready, so slow AI
   * responses never hit Twilio's 15-second webhook timeout.
   */
  @Post("twilio/messages")
  @HttpCode(200)
  async twilioMessage(@Req() req: Request, @Res() res: Response, @Headers("x-twilio-signature") sig?: string) {
    const p = req.body as Record<string, string>;
    if (!this.twilio.isValidSignature("/webhooks/twilio/messages", sig, p)) {
      throw new ForbiddenException("Invalid Twilio signature");
    }
    res.type("text/xml").send(EMPTY_TWIML);

    const sid = p.MessageSid ?? p.SmsMessageSid;
    if (!sid || !p.From || !p.To) return;
    if (!(await this.firstDelivery("twilio", "message", sid, p))) return;

    const isWhatsApp = p.From.startsWith("whatsapp:");
    const type = isWhatsApp ? "whatsapp" : "sms";
    const to = p.To.replace(/^whatsapp:/, "");
    const from = p.From.replace(/^whatsapp:/, "");

    setImmediate(async () => {
      try {
        const [channel] = await this.db
          .select()
          .from(channels)
          .where(and(eq(channels.type, type), eq(channels.address, to), eq(channels.enabled, true)));
        if (!channel) throw new Error(`No enabled ${type} channel for ${to}`);
        const body = p.Body?.trim() || (Number(p.NumMedia) > 0 ? "[Customer sent an attachment]" : "");
        await this.conversations.handleInbound({ channel, from, body, externalId: sid, profileName: p.ProfileName });
        await this.markProcessed("twilio", sid);
      } catch (err) {
        this.logger.error(`Twilio message ${sid} failed: ${(err as Error).message}`);
        await this.markProcessed("twilio", sid, (err as Error).message);
      }
    });
  }

  /** Delivery receipts for messages we sent. */
  @Post("twilio/status")
  @HttpCode(204)
  async twilioStatus(@Req() req: Request, @Headers("x-twilio-signature") sig?: string) {
    const p = req.body as Record<string, string>;
    if (!this.twilio.isValidSignature("/webhooks/twilio/status", sig, p)) {
      throw new ForbiddenException("Invalid Twilio signature");
    }
    if (p.MessageSid && p.MessageStatus) {
      await this.conversations.applyDeliveryStatus(p.MessageSid, p.MessageStatus, p.ErrorCode);
    }
  }

  /* ------------------------------------------------------------- Vapi */

  @Post("vapi")
  @HttpCode(200)
  async vapiEvent(@Req() req: Request, @Body() body: { message?: VapiMessage }) {
    if (!this.vapi.isAuthorized(req.headers)) throw new ForbiddenException("Invalid Vapi credentials");
    const message = body?.message;
    if (!message?.type) return {};
    const call = message.call ?? ({ id: "unknown" } as VapiCall);

    switch (message.type) {
      case "assistant-request":
        return this.calls.assistantForInboundCall(call);

      case "tool-calls":
        return this.calls.runToolCalls(call, message.toolCallList ?? []);

      case "status-update":
        if (message.status) await this.calls.updateStatus(call, message.status);
        return {};

      case "end-of-call-report":
        if (await this.firstDelivery("vapi", message.type, `${call.id}:eocr`, { callId: call.id })) {
          await this.calls.saveEndOfCallReport(call, message as EndOfCallReport);
          await this.markProcessed("vapi", `${call.id}:eocr`);
        }
        return {};

      default:
        return {};
    }
  }

  /* ---------------------------------------------------------- helpers */

  /** Records the event; returns false if we have already seen it. */
  private async firstDelivery(provider: string, eventType: string, externalId: string, payload: unknown) {
    const inserted = await this.db
      .insert(webhookEvents)
      .values({ provider, eventType, externalId, payload: payload as object })
      .onConflictDoNothing()
      .returning({ id: webhookEvents.id });
    return inserted.length > 0;
  }

  private async markProcessed(provider: string, externalId: string, error?: string) {
    await this.db
      .update(webhookEvents)
      .set({ processedAt: new Date(), error: error ?? null })
      .where(and(eq(webhookEvents.provider, provider), eq(webhookEvents.externalId, externalId)));
  }
}

interface VapiMessage extends EndOfCallReport {
  type: string;
  call?: VapiCall;
  status?: string;
  toolCallList?: { id: string; function: { name: string; arguments: unknown } }[];
}

@Module({
  imports: [ConversationsModule, CallsModule],
  controllers: [WebhooksController],
})
export class WebhooksModule {}
