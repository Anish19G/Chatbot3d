/**
 * Knowledge base: stores a business's documents and finds the passages most
 * relevant to a customer's question (retrieval-augmented generation).
 *
 * Ingest:  document -> split into overlapping chunks -> embed -> store vectors
 * Search:  question -> embed -> nearest chunks by cosine similarity (pgvector)
 */
import { Inject, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { and, cosineDistance, desc, eq, sql } from "drizzle-orm";
import { DB, type Database } from "../db/db.module.js";
import { knowledgeChunks, knowledgeDocuments } from "../db/schema.js";
import { LLM_PROVIDER, type LlmProvider } from "../ai/llm.types.js";
import { chunkText } from "./chunk.js";

export { chunkText };

const EMBED_BATCH = 64;
/** Below this cosine similarity a passage is treated as unrelated. */
const MIN_SIMILARITY = { real: 0.2, simulated: 0.05 };

export interface KnowledgeHit {
  content: string;
  title: string;
  similarity: number;
}

@Injectable()
export class KnowledgeService {
  private readonly logger = new Logger(KnowledgeService.name);

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(LLM_PROVIDER) private readonly llm: LlmProvider,
  ) {}

  list(orgId: string) {
    return this.db
      .select({
        id: knowledgeDocuments.id,
        title: knowledgeDocuments.title,
        sourceType: knowledgeDocuments.sourceType,
        status: knowledgeDocuments.status,
        chunkCount: knowledgeDocuments.chunkCount,
        error: knowledgeDocuments.error,
        updatedAt: knowledgeDocuments.updatedAt,
      })
      .from(knowledgeDocuments)
      .where(eq(knowledgeDocuments.orgId, orgId))
      .orderBy(desc(knowledgeDocuments.updatedAt));
  }

  async get(orgId: string, id: string) {
    const [doc] = await this.db
      .select()
      .from(knowledgeDocuments)
      .where(and(eq(knowledgeDocuments.orgId, orgId), eq(knowledgeDocuments.id, id)));
    if (!doc) throw new NotFoundException("Document not found");
    return doc;
  }

  /** Creates (or replaces) a document and indexes it. */
  async upsert(orgId: string, input: { id?: string; title: string; content: string }) {
    let docId = input.id;
    if (docId) {
      await this.get(orgId, docId);
      await this.db
        .update(knowledgeDocuments)
        .set({ title: input.title, content: input.content, status: "processing", error: null })
        .where(eq(knowledgeDocuments.id, docId));
    } else {
      const [doc] = await this.db
        .insert(knowledgeDocuments)
        .values({ orgId, title: input.title, content: input.content })
        .returning({ id: knowledgeDocuments.id });
      docId = doc.id;
    }
    await this.index(orgId, docId, input.title, input.content);
    return this.get(orgId, docId);
  }

  async remove(orgId: string, id: string) {
    await this.get(orgId, id);
    await this.db.delete(knowledgeDocuments).where(eq(knowledgeDocuments.id, id));
  }

  /**
   * Re-indexes every document of an organization. Needed after switching
   * between simulated and real embeddings: old vectors don't match new ones.
   */
  async reindexAll(orgId: string) {
    const docs = await this.db
      .select({ id: knowledgeDocuments.id, title: knowledgeDocuments.title, content: knowledgeDocuments.content })
      .from(knowledgeDocuments)
      .where(eq(knowledgeDocuments.orgId, orgId));
    for (const d of docs) {
      await this.db.update(knowledgeDocuments).set({ status: "processing", error: null }).where(eq(knowledgeDocuments.id, d.id));
      await this.index(orgId, d.id, d.title, d.content);
    }
    return { documents: docs.length };
  }

  private async index(orgId: string, documentId: string, title: string, content: string) {
    try {
      const pieces = chunkText(content).map((c) => `${title}\n${c}`);
      const vectors: number[][] = [];
      for (let i = 0; i < pieces.length; i += EMBED_BATCH) {
        vectors.push(...(await this.llm.embed(pieces.slice(i, i + EMBED_BATCH))));
      }
      await this.db.transaction(async (tx) => {
        await tx.delete(knowledgeChunks).where(eq(knowledgeChunks.documentId, documentId));
        if (pieces.length) {
          await tx.insert(knowledgeChunks).values(
            pieces.map((p, i) => ({ orgId, documentId, position: i, content: p, embedding: vectors[i] })),
          );
        }
        await tx
          .update(knowledgeDocuments)
          .set({ status: "ready", chunkCount: pieces.length })
          .where(eq(knowledgeDocuments.id, documentId));
      });
    } catch (err) {
      this.logger.error(`Indexing failed for ${documentId}: ${(err as Error).message}`);
      await this.db
        .update(knowledgeDocuments)
        .set({ status: "failed", error: (err as Error).message.slice(0, 500) })
        .where(eq(knowledgeDocuments.id, documentId));
    }
  }

  /** Top-k passages for a question, scoped to one organization. */
  async search(orgId: string, query: string, k = 4): Promise<KnowledgeHit[]> {
    const [embedding] = await this.llm.embed([query]);
    const similarity = sql<number>`1 - (${cosineDistance(knowledgeChunks.embedding, embedding)})`;
    const rows = await this.db
      .select({ content: knowledgeChunks.content, title: knowledgeDocuments.title, similarity })
      .from(knowledgeChunks)
      .innerJoin(knowledgeDocuments, eq(knowledgeDocuments.id, knowledgeChunks.documentId))
      .where(eq(knowledgeChunks.orgId, orgId))
      .orderBy(cosineDistance(knowledgeChunks.embedding, embedding))
      .limit(k);
    return rows
      .map((r) => ({ ...r, similarity: Number(r.similarity) }))
      .filter((r) => r.similarity >= (this.llm.embeddings === "simulated" ? MIN_SIMILARITY.simulated : MIN_SIMILARITY.real));
  }
}
