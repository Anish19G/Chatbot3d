/**
 * Sign-up creates a new tenant: organization + owner user + a starter AI
 * agent + a web chat channel, so a new customer can test the AI in minutes.
 */
import { ConflictException, Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { DB, type Database } from "../db/db.module.js";
import { agents, channels, memberships, organizations, users } from "../db/schema.js";
import type { AuthUser, Role } from "./auth.guard.js";

export const DEFAULT_HOURS = {
  mon: ["09:00", "17:00"],
  tue: ["09:00", "17:00"],
  wed: ["09:00", "17:00"],
  thu: ["09:00", "17:00"],
  fri: ["09:00", "17:00"],
  sat: null,
  sun: null,
} as Record<string, [string, string] | null>;

export function newWidgetKey() {
  return `wc_${randomBytes(12).toString("hex")}`;
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly jwt: JwtService,
  ) {}

  async register(input: { orgName: string; name: string; email: string; password: string }) {
    const email = input.email.toLowerCase().trim();
    const [exists] = await this.db.select({ id: users.id }).from(users).where(eq(users.email, email));
    if (exists) throw new ConflictException("An account with this email already exists");

    const passwordHash = await bcrypt.hash(input.password, 12);
    const slugBase = input.orgName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "org";

    const result = await this.db.transaction(async (tx) => {
      const [org] = await tx
        .insert(organizations)
        .values({ name: input.orgName.trim(), slug: `${slugBase}-${randomBytes(3).toString("hex")}` })
        .returning();
      const [user] = await tx.insert(users).values({ email, passwordHash, name: input.name.trim() }).returning();
      await tx.insert(memberships).values({ userId: user.id, orgId: org.id, role: "owner" });
      const [agent] = await tx
        .insert(agents)
        .values({
          orgId: org.id,
          name: "Ava",
          isDefault: true,
          greeting: `Hi, thanks for contacting ${org.name}! This is Ava. How can I help you today?`,
          instructions: `You help customers of ${org.name}. Answer questions, take booking and callback requests, and hand over to the team when needed. Be warm, patient and efficient.`,
          businessHours: DEFAULT_HOURS,
        })
        .returning();
      await tx.insert(channels).values({
        orgId: org.id,
        agentId: agent.id,
        type: "webchat",
        name: "Website chat",
        address: newWidgetKey(),
        provider: "internal",
      });
      return { org, user };
    });

    return this.issue(result.user, result.org.id, "owner");
  }

  async login(emailRaw: string, password: string) {
    const email = emailRaw.toLowerCase().trim();
    const [user] = await this.db.select().from(users).where(eq(users.email, email));
    // Same error for unknown email and wrong password (no account probing).
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new UnauthorizedException("Incorrect email or password");
    }
    const [m] = await this.db
      .select()
      .from(memberships)
      .where(eq(memberships.userId, user.id))
      .orderBy(asc(memberships.createdAt))
      .limit(1);
    if (!m) throw new UnauthorizedException("This user has no organization");
    return this.issue(user, m.orgId, m.role);
  }

  async me(u: AuthUser) {
    const [row] = await this.db
      .select({ org: organizations, role: memberships.role })
      .from(memberships)
      .innerJoin(organizations, eq(organizations.id, memberships.orgId))
      .where(and(eq(memberships.userId, u.sub), eq(memberships.orgId, u.orgId)));
    return { user: { id: u.sub, email: u.email, name: u.name, role: row?.role }, organization: row?.org };
  }

  private async issue(user: { id: string; email: string; name: string }, orgId: string, role: Role) {
    const payload: AuthUser = { sub: user.id, orgId, role, email: user.email, name: user.name };
    return { accessToken: await this.jwt.signAsync(payload), user: { id: user.id, email: user.email, name: user.name, role }, orgId };
  }
}
