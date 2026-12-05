/**
 * Splits a document into overlapping chunks for embedding.
 * Paragraph boundaries are kept where possible so each chunk reads naturally;
 * the overlap means a fact that spans two chunks is still found.
 */
const CHUNK_SIZE = 900; // characters
const CHUNK_OVERLAP = 150;

/** Splits text on paragraph boundaries into ~CHUNK_SIZE pieces with overlap. */
export function chunkText(text: string): string[] {
  const paragraphs = text.replace(/\r/g, "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const chunks: string[] = [];
  let current = "";
  for (const p of paragraphs) {
    if ((current + "\n\n" + p).length > CHUNK_SIZE && current) {
      chunks.push(current);
      current = current.slice(-CHUNK_OVERLAP) + "\n\n" + p;
    } else {
      current = current ? `${current}\n\n${p}` : p;
    }
    while (current.length > CHUNK_SIZE * 1.5) {
      chunks.push(current.slice(0, CHUNK_SIZE));
      current = current.slice(CHUNK_SIZE - CHUNK_OVERLAP);
    }
  }
  if (current.trim()) chunks.push(current);
  return chunks;
}
