/**
 * Records billable usage per organization (AI tokens, call seconds, messages).
 * The billing system (e.g. Stripe metered prices) reads these rows.
 */
import { Inject, Injectable } from "@nestjs/common";
import { DB, type Database } from "../db/db.module.js";
import { usageRecords } from "../db/schema.js";

type Kind = (typeof usageRecords.$inferInsert)["kind"];

@Injectable()
export class UsageService {
  constructor(@Inject(DB) private readonly db: Database) {}

  async record(orgId: string, kind: Kind, quantity: number, refId?: string, costUsd?: number) {
    if (!quantity || quantity < 0) return;
    await this.db.insert(usageRecords).values({
      orgId,
      kind,
      quantity: Math.round(quantity),
      refId,
      costUsd: costUsd === undefined ? undefined : costUsd.toFixed(4),
    });
  }
}
