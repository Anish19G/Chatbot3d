import { Controller, Get, Module, Post } from "@nestjs/common";
import { CurrentUser, Roles, type AuthUser } from "../auth/auth.guard.js";
import { NotificationsService } from "./notifications.service.js";

@Controller("api/notifications")
class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  /** The latest owner alerts, newest first. */
  @Get()
  list(@CurrentUser() u: AuthUser) {
    return this.notifications.list(u.orgId);
  }

  @Roles("owner", "admin")
  @Post("test")
  test(@CurrentUser() u: AuthUser) {
    return this.notifications.sendTest(u.orgId);
  }
}

@Module({ controllers: [NotificationsController], providers: [NotificationsService] })
export class NotificationsModule {}
