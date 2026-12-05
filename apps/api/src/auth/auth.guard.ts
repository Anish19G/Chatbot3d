/**
 * Global JWT guard + decorators.
 *
 * Every route requires a valid token unless marked @Public(). The token's
 * payload carries the user's org and role; @CurrentUser() exposes it, and
 * services use user.orgId to scope every query to that tenant.
 */
import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import type { Request } from "express";

export type Role = "owner" | "admin" | "agent";

export interface AuthUser {
  sub: string; // user id
  orgId: string;
  role: Role;
  email: string;
  name: string;
}

const IS_PUBLIC = "isPublic";
const ROLES = "roles";

/** Skip authentication (webhooks, public web chat, login). */
export const Public = () => SetMetadata(IS_PUBLIC, true);
/** Restrict a route to some roles, e.g. @Roles("owner", "admin"). */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles);

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  return ctx.switchToHttp().getRequest<Request & { user: AuthUser }>().user;
});

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const header = req.headers.authorization;
    // EventSource (SSE) cannot set headers, so the events route may pass ?token=.
    const token = header?.startsWith("Bearer ") ? header.slice(7) : (req.query.token as string | undefined);
    if (!token) throw new UnauthorizedException();

    try {
      req.user = await this.jwt.verifyAsync<AuthUser>(token);
    } catch {
      throw new UnauthorizedException("Invalid or expired token");
    }

    const roles = this.reflector.getAllAndOverride<Role[]>(ROLES, targets);
    if (roles?.length && !roles.includes(req.user.role)) {
      throw new ForbiddenException("Your role cannot do this");
    }
    return true;
  }
}
