import type { SearchResult, SearchSource } from "@/types";

/** A retrieved passage used to ground quiz / study generation (RAG). */
export interface RagChunk {
  id: string;
  title: string;
  url: string;
  text: string;
  score: number;
}

const STOP_WORDS = new Set([
  "a",
  "an",
  "the",
  "and",
  "or",
  "of",
  "to",
  "in",
  "on",
  "for",
  "is",
  "are",
  "was",
  "were",
  "with",
  "as",
  "by",
  "from",
  "that",
  "this",
  "it",
  "at",
  "be",
  "about",
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP_WORDS.has(w));
}

/**
 * Score how relevant a source passage is to the topic (simple lexical retrieval —
 * good enough for hackathon RAG without a vector DB).
 */
export function scoreChunk(topic: string, text: string, title = ""): number {
  const queryTerms = new Set(tokenize(topic));
  if (queryTerms.size === 0) return 0;
  const hay = tokenize(`${title} ${text}`);
  if (hay.length === 0) return 0;
  let hits = 0;
  for (const w of hay) if (queryTerms.has(w)) hits += 1;
  // Prefer denser overlap; title matches count extra via being in hay early.
  return hits / queryTerms.size + Math.min(hits, 8) * 0.05;
}

/** Turn search sources into ranked RAG chunks. */
export function retrieveChunks(
  topic: string,
  sources: SearchSource[],
  opts?: { topK?: number; maxCharsPerChunk?: number }
): RagChunk[] {
  const topK = opts?.topK ?? 5;
  const maxChars = opts?.maxCharsPerChunk ?? 500;

  const chunks: RagChunk[] = (sources ?? [])
    .map((s, i) => {
      const text = [s.summary, ...(s.highlights ?? [])]
        .filter(Boolean)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, maxChars);
      return {
        id: `src-${i + 1}`,
        title: s.title || s.url || `Source ${i + 1}`,
        url: s.url || "",
        text,
        score: scoreChunk(topic, text, s.title || ""),
      };
    })
    .filter((c) => c.text.length >= 40)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  return chunks;
}

/**
 * Build the RAG prompt block: overview + retrieved passages from the search
 * the learner just saw.
 */
export function buildQuizRagContext(result: SearchResult): string {
  const overview = [
    result.tldr?.trim(),
    result.keyTakeaways?.length
      ? `Key takeaways:\n- ${result.keyTakeaways.join("\n- ")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  const chunks = retrieveChunks(result.query, result.sources, {
    topK: 5,
    maxCharsPerChunk: 420,
  });

  if (chunks.length === 0) {
    return overview.slice(0, 3500);
  }

  const passages = chunks
    .map(
      (c, i) =>
        `[Passage ${i + 1}] ${c.title}\n${c.text}${c.url ? `\n(source: ${c.url})` : ""}`
    )
    .join("\n\n");

  return [
    "=== Learner summary ===",
    overview,
    "",
    "=== Retrieved passages (use these to write the quiz) ===",
    passages,
  ]
    .filter(Boolean)
    .join("\n")
    .slice(0, 6000);
}

/** True when context looks like RAG-augmented passages (not just a short TL;DR). */
export function isRagContext(context: string | undefined | null): boolean {
  if (!context) return false;
  return (
    context.includes("=== Retrieved passages") ||
    (context.includes("[Passage ") && context.length >= 600)
  );
}
