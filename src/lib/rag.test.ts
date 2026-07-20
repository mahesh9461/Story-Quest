import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  buildQuizRagContext,
  isRagContext,
  retrieveChunks,
  scoreChunk,
} from "./rag";
import type { SearchResult } from "@/types";

describe("scoreChunk", () => {
  it("scores topical overlap higher than unrelated text", () => {
    const topic = "angular framework";
    const related = scoreChunk(
      topic,
      "Angular is a TypeScript framework for building web apps with components."
    );
    const unrelated = scoreChunk(topic, "Baking bread needs flour water and yeast.");
    assert.ok(related > unrelated);
  });
});

describe("retrieveChunks", () => {
  it("returns top relevant sources only", () => {
    const chunks = retrieveChunks("react hooks", [
      {
        title: "React Hooks Guide",
        url: "https://example.com/hooks",
        summary:
          "useState and useEffect are the core React hooks for state and side effects in function components.",
        highlights: ["useState manages local state"],
      },
      {
        title: "Cooking Pasta",
        url: "https://example.com/pasta",
        summary: "Boil water add salt then pasta for ten minutes.",
        highlights: [],
      },
    ]);
    assert.ok(chunks.length >= 1);
    assert.match(chunks[0]!.title, /React/i);
  });
});

describe("buildQuizRagContext", () => {
  it("includes retrieved passages block", () => {
    const result: SearchResult = {
      query: "photosynthesis",
      source: "exa",
      tldr: "Photosynthesis converts light into chemical energy in plants.",
      keyTakeaways: ["Chlorophyll absorbs light", "Produces glucose and oxygen"],
      relatedConcepts: ["chloroplast"],
      difficulty: "beginner",
      sources: [
        {
          title: "Plant Energy",
          url: "https://example.com/photo",
          summary:
            "In photosynthesis, chlorophyll captures photons and drives reactions that produce glucose and oxygen in chloroplasts.",
          highlights: ["light-dependent reactions"],
        },
      ],
    };
    const ctx = buildQuizRagContext(result);
    assert.ok(isRagContext(ctx));
    assert.match(ctx, /Retrieved passages/);
    assert.match(ctx, /Plant Energy/);
  });
});
