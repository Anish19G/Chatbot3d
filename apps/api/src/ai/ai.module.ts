import { Module } from "@nestjs/common";
import { KnowledgeService } from "../knowledge/knowledge.service.js";
import { KnowledgeController } from "../knowledge/knowledge.controller.js";
import { ToolsService } from "./tools.service.js";
import { OrchestratorService } from "./orchestrator.service.js";

@Module({
  controllers: [KnowledgeController],
  providers: [KnowledgeService, ToolsService, OrchestratorService],
  exports: [KnowledgeService, ToolsService, OrchestratorService],
})
export class AiModule {}
