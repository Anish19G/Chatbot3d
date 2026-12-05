import { Controller, Get, Module } from "@nestjs/common";
import { Public } from "./auth/auth.guard.js";
import { CoreModule } from "./core.module.js";
import { AuthModule } from "./auth/auth.module.js";
import { AiModule } from "./ai/ai.module.js";
import { AgentsModule } from "./agents/agents.module.js";
import { ChannelsModule } from "./channels/channels.module.js";
import { ConversationsModule } from "./conversations/conversations.module.js";
import { CallsModule } from "./calls/calls.module.js";
import { WebhooksModule } from "./webhooks/webhooks.module.js";
import { WebchatModule } from "./webchat/webchat.module.js";
import { AnalyticsModule } from "./analytics/analytics.module.js";
import { NotificationsModule } from "./notifications/notifications.module.js";

@Public()
@Controller("health")
class HealthController {
  @Get()
  health() {
    return { status: "ok", time: new Date().toISOString() };
  }
}

@Module({
  imports: [
    CoreModule,
    AuthModule,
    AiModule,
    AgentsModule,
    ChannelsModule,
    ConversationsModule,
    CallsModule,
    WebhooksModule,
    WebchatModule,
    AnalyticsModule,
    NotificationsModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
