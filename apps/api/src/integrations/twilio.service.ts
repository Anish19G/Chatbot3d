/**
 * Twilio: sends SMS and WhatsApp messages and verifies inbound webhooks.
 *
 * Without TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN it runs in simulated mode:
 * messages are logged and given a fake SID, so the full flow works locally.
 */
import { Inject, Injectable, Logger } from "@nestjs/common";
import twilio from "twilio";
import { randomUUID } from "node:crypto";
import { ENV, type Env } from "../config/env.js";

export interface SendResult {
  sid: string;
  status: "queued" | "sent" | "failed";
  simulated: boolean;
  error?: string;
}

@Injectable()
export class TwilioService {
  private readonly logger = new Logger(TwilioService.name);
  private readonly client?: ReturnType<typeof twilio>;

  constructor(@Inject(ENV) private readonly env: Env) {
    if (env.twilio.accountSid && env.twilio.authToken) {
      this.client = twilio(env.twilio.accountSid, env.twilio.authToken);
    } else {
      this.logger.warn("Twilio credentials not set: SMS/WhatsApp sends are simulated.");
    }
  }

  get simulated() {
    return !this.client;
  }

  /** Sends an SMS or WhatsApp message from one of the tenant's numbers. */
  async send(kind: "sms" | "whatsapp", from: string, to: string, body: string): Promise<SendResult> {
    const prefix = kind === "whatsapp" ? "whatsapp:" : "";
    if (!this.client) {
      this.logger.log(`[simulated ${kind}] ${from} -> ${to}: ${body}`);
      return { sid: `SIM${randomUUID().replace(/-/g, "")}`, status: "sent", simulated: true };
    }
    try {
      const msg = await this.client.messages.create({
        from: prefix + from,
        to: prefix + to,
        body,
        statusCallback: `${this.env.publicApiUrl}/webhooks/twilio/status`,
      });
      return { sid: msg.sid, status: "queued", simulated: false };
    } catch (err) {
      const error = (err as Error).message;
      this.logger.error(`Twilio send failed: ${error}`);
      return { sid: "", status: "failed", simulated: false, error };
    }
  }

  /**
   * Verifies X-Twilio-Signature (HMAC-SHA1 of URL + sorted params).
   * The URL must be exactly what Twilio called, so it is rebuilt from PUBLIC_API_URL.
   */
  isValidSignature(path: string, signature: string | undefined, params: Record<string, string>): boolean {
    if (!this.env.twilio.validateSignatures) return true;
    if (!this.env.twilio.authToken || !signature) return false;
    return twilio.validateRequest(this.env.twilio.authToken, signature, this.env.publicApiUrl + path, params);
  }
}
