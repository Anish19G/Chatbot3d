import { Body, Controller, Get, Module, Param, ParseUUIDPipe, Post } from "@nestjs/common";
import { IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from "class-validator";
import { AiModule } from "../ai/ai.module.js";
import { ConversationsModule } from "../conversations/conversations.module.js";
import { CurrentUser, Roles, type AuthUser } from "../auth/auth.guard.js";
import { CallsService } from "./calls.service.js";

class OutboundCallDto {
  @Matches(/^\+[1-9]\d{7,14}$/, { message: "to must be E.164, e.g. +61412345678" }) to: string;
  @IsOptional() @IsString() @MaxLength(80) name?: string;
  @IsString() @MinLength(5) @MaxLength(500) purpose: string;
  @IsOptional() @IsUUID() channelId?: string;
}

class AttachDto {
  @IsString() @MinLength(5) @MaxLength(100) vapiCallId: string;
}

@Controller("api/calls")
class CallsController {
  constructor(private readonly calls: CallsService) {}

  @Get()
  list(@CurrentUser() u: AuthUser) {
    return this.calls.list(u.orgId);
  }

  /** Browser voice test: returns the assistant for Vapi's Web SDK. */
  @Roles("owner", "admin")
  @Post("web-test")
  webTest(@CurrentUser() u: AuthUser) {
    return this.calls.startWebTest(u.orgId);
  }

  @Roles("owner", "admin")
  @Post("web-test/:id/attach")
  attachWebTest(@CurrentUser() u: AuthUser, @Param("id", ParseUUIDPipe) id: string, @Body() dto: AttachDto) {
    return this.calls.attachWebTest(u.orgId, id, dto.vapiCallId);
  }

  @Roles("owner", "admin")
  @Post("outbound")
  outbound(@CurrentUser() u: AuthUser, @Body() dto: OutboundCallDto) {
    return this.calls.startOutbound(u.orgId, dto);
  }
}

@Module({
  imports: [AiModule, ConversationsModule],
  controllers: [CallsController],
  providers: [CallsService],
  exports: [CallsService],
})
export class CallsModule {}
