import { Module } from "@nestjs/common";
import { AiModule } from "../ai/ai.module.js";
import { ConversationsService } from "./conversations.service.js";
import { ActionsController, ConversationsController, EventsController } from "./conversations.controller.js";

@Module({
  imports: [AiModule],
  controllers: [ConversationsController, ActionsController, EventsController],
  providers: [ConversationsService],
  exports: [ConversationsService],
})
export class ConversationsModule {}
