import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put } from "@nestjs/common";
import { IsString, MaxLength, MinLength } from "class-validator";
import { CurrentUser, Roles, type AuthUser } from "../auth/auth.guard.js";
import { KnowledgeService } from "./knowledge.service.js";

class DocumentDto {
  @IsString() @MinLength(2) @MaxLength(200) title: string;
  @IsString() @MinLength(10) @MaxLength(200_000) content: string;
}

class SearchDto {
  @IsString() @MinLength(2) @MaxLength(500) query: string;
}

@Controller("api/knowledge")
export class KnowledgeController {
  constructor(private readonly knowledge: KnowledgeService) {}

  @Get()
  list(@CurrentUser() u: AuthUser) {
    return this.knowledge.list(u.orgId);
  }

  @Get(":id")
  get(@CurrentUser() u: AuthUser, @Param("id", ParseUUIDPipe) id: string) {
    return this.knowledge.get(u.orgId, id);
  }

  @Roles("owner", "admin")
  @Post()
  create(@CurrentUser() u: AuthUser, @Body() dto: DocumentDto) {
    return this.knowledge.upsert(u.orgId, dto);
  }

  @Roles("owner", "admin")
  @Put(":id")
  update(@CurrentUser() u: AuthUser, @Param("id", ParseUUIDPipe) id: string, @Body() dto: DocumentDto) {
    return this.knowledge.upsert(u.orgId, { ...dto, id });
  }

  @Roles("owner", "admin")
  @Delete(":id")
  async remove(@CurrentUser() u: AuthUser, @Param("id", ParseUUIDPipe) id: string) {
    await this.knowledge.remove(u.orgId, id);
    return { ok: true };
  }

  /** Re-indexes every document, e.g. after adding an OpenAI key. */
  @Roles("owner", "admin")
  @Post("reindex")
  reindex(@CurrentUser() u: AuthUser) {
    return this.knowledge.reindexAll(u.orgId);
  }

  /** Lets the business test what the AI would find for a question. */
  @Post("search")
  search(@CurrentUser() u: AuthUser, @Body() dto: SearchDto) {
    return this.knowledge.search(u.orgId, dto.query);
  }
}
