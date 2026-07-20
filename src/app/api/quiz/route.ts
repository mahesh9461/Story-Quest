import { NextResponse } from "next/server";

import type { Difficulty, Quiz } from "@/types";
import {
  generateQuizWithExa,
  isExaConfigured,
  RateLimitedError,
} from "@/lib/exa";
import { generateQuiz, isGeminiConfigured } from "@/lib/gemini";
import { isRagContext } from "@/lib/rag";

export const runtime = "nodejs";
/** Allow Exa retries (up to 4 × 10s) plus Gemini fallback in one request. */
export const maxDuration = 120;

const DIFFICULTIES: Difficulty[] = ["beginner", "intermediate", "advanced"];
const EXA_ATTEMPTS = 4;
const EXA_RETRY_MS = 10_000;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function POST(request: Request) {
  if (!isExaConfigured() && !isGeminiConfigured()) {
    return NextResponse.json(
      {
        error:
          "Quizzes need EXA_API_KEY or GEMINI_API_KEY. Add one to enable this feature.",
      },
      { status: 503 }
    );
  }

  let topic = "";
  let context = "";
  let difficulty: Difficulty = "intermediate";
  let numQuestions = 5;
  try {
    const body = await request.json();
    topic = String(body?.topic ?? "").trim();
    // RAG context can be longer (retrieved passages from the search step).
    context = String(body?.context ?? "").slice(0, 6000);
    if (DIFFICULTIES.includes(body?.difficulty)) difficulty = body.difficulty;
    if (Number.isFinite(body?.numQuestions)) {
      numQuestions = Number(body.numQuestions);
    }
  } catch {
    // fall through to validation
  }

  if (!topic) {
    return NextResponse.json({ error: "A topic is required." }, { status: 400 });
  }

  let quiz: Quiz | null = null;
  let usedRag = false;
  let usedFallback = false;

  // 1) RAG path: when the client sent retrieved search passages, generate from
  //    those first (no second web crawl). This is retrieve → augment → generate.
  if (isRagContext(context) && isGeminiConfigured()) {
    try {
      quiz = await generateQuiz({ topic, context, difficulty, numQuestions });
      usedRag = true;
    } catch (error) {
      console.error("[quiz] RAG generation error:", error);
    }
  }

  // 2) Exa live retrieval if RAG wasn't available / failed.
  if (!quiz && isExaConfigured()) {
    for (let attempt = 1; attempt <= EXA_ATTEMPTS; attempt++) {
      try {
        quiz = await generateQuizWithExa({
          topic,
          context,
          difficulty,
          numQuestions,
        });
        break;
      } catch (error) {
        const rateLimited = error instanceof RateLimitedError;
        if (!rateLimited) {
          console.error(`[quiz] Exa attempt ${attempt}/${EXA_ATTEMPTS}:`, error);
        } else {
          console.warn(
            `[quiz] Exa rate limited on attempt ${attempt}/${EXA_ATTEMPTS}`
          );
        }
        if (attempt < EXA_ATTEMPTS) {
          const waitMs =
            rateLimited && error.retryAfterMs > 0
              ? Math.max(error.retryAfterMs, EXA_RETRY_MS)
              : EXA_RETRY_MS;
          await sleep(waitMs);
        }
      }
    }
  }

  // 3) Gemini fallback (with whatever context we have).
  if (!quiz && isGeminiConfigured()) {
    usedFallback = true;
    try {
      quiz = await generateQuiz({ topic, context, difficulty, numQuestions });
    } catch (error) {
      console.error("[quiz] Gemini fallback error:", error);
    }
  }

  if (!quiz) {
    return NextResponse.json(
      {
        error: "Couldn't build a quiz right now. Please try again.",
      },
      { status: 502 }
    );
  }

  const headers: Record<string, string> = {};
  if (usedRag) headers["x-quiz-rag"] = "1";
  if (usedFallback) headers["x-quiz-fallback"] = "1";

  return NextResponse.json(quiz, {
    headers: Object.keys(headers).length ? headers : undefined,
  });
}
