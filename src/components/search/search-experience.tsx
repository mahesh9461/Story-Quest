"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";

import type { SearchResult } from "@/types";
import { SearchBar } from "@/components/search/search-bar";
import { SearchResults } from "@/components/search/search-results";
import { CategoryBrowser } from "@/components/search/category-browser";
import { MicButton } from "@/components/voice/mic-button";
import { useVoiceMode, useVoiceCommands } from "@/components/voice/voice-mode-provider";
import { extractSearchTopic } from "@/lib/voice/transcript";

function buildNarration(result: SearchResult): string {
  const takeaways = result.keyTakeaways.length
    ? ` Key takeaways: ${result.keyTakeaways.join(". ")}.`
    : "";
  return `${result.tldr}${takeaways}`;
}

export function SearchExperience({
  initialQuery = "",
}: {
  initialQuery?: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const voice = useVoiceMode();
  const topicFromUrl = searchParams.get("topic") ?? initialQuery;
  const [query, setQuery] = React.useState(topicFromUrl);
  const [result, setResult] = React.useState<SearchResult | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const abortRef = React.useRef<AbortController | null>(null);
  const lastSearchedRef = React.useRef("");
  const spokenForRef = React.useRef<string | null>(null);

  const runSearch = React.useCallback(
    async (q: string) => {
      const trimmed = q.trim();
      if (!trimmed) return;

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      lastSearchedRef.current = trimmed.toLowerCase();
      setLoading(true);
      setError(null);
      setQuery(trimmed);
      // New topic — allow auto-narration again.
      spokenForRef.current = null;

      // Reflect the query in the URL (shareable, back-button friendly).
      router.replace(`/explore?topic=${encodeURIComponent(trimmed)}`, {
        scroll: false,
      });

      try {
        const res = await fetch("/api/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: trimmed }),
          signal: controller.signal,
        });

        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || "Search failed. Please try again.");
        }

        const data: SearchResult = await res.json();
        setResult(data);
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        const message = (err as Error).message;
        setError(message);
        toast.error(message);
      } finally {
        setLoading(false);
      }
    },
    [router]
  );

  // Soft-nav voice commands update ?topic= — listen to searchParams, not just SSR props.
  React.useEffect(() => {
    const q = topicFromUrl.trim();
    if (q && q.toLowerCase() !== lastSearchedRef.current) {
      void runSearch(q);
    }
  }, [topicFromUrl, runSearch]);

  // Read the summary aloud automatically when voice mode is on.
  React.useEffect(() => {
    if (!voice.enabled || !result) return;
    if (spokenForRef.current === result.query) return;
    spokenForRef.current = result.query;
    void voice.speak(buildNarration(result));
  }, [result, voice]);

  // Voice commands available while viewing search results.
  // Page registry wins over global — runSearch in place (don't rely on URL alone).
  useVoiceCommands("search", [
    {
      // Exclude "study in depth" so the deep-dive command still wins.
      pattern:
        /(?:search|explore|learn|find|look up|tell me about|teach me)(?:\s+(?:for|about))?\s+(.+)|\bstudy\s+(?!in\s+depth\b)(.+)/,
      description: "Search another topic by voice",
      run: (m) => {
        const q =
          extractSearchTopic(m[0] ?? "") ?? (m[1] || m[2] || "").trim();
        if (!q) return;
        voice.stopSpeaking();
        void runSearch(q);
      },
    },
    {
      pattern: /\b(read|read it|read summary|read again|listen|summary)\b/,
      description: "Read the current summary",
      run: () => {
        if (result) void voice.speak(buildNarration(result));
      },
    },
    {
      pattern:
        /\b(stop|pause|quiet|silence|shut up|be quiet|enough|stop talking|stop reading|hold on)\b/,
      description: "Pause narration",
      run: () => {
        voice.stopSpeaking();
      },
    },
  ]);

  return (
    <div className="space-y-8">
      <SearchBar
        value={query}
        onChange={setQuery}
        onSearch={runSearch}
        loading={loading}
        autoFocus={!initialQuery}
        rightSlot={
          <MicButton
            onInterim={setQuery}
            onTranscript={(text) => {
              setQuery(text);
              runSearch(text);
            }}
            disabled={loading}
          />
        }
      />
      {result || loading || error ? (
        <SearchResults
          result={result}
          loading={loading}
          error={error}
          onConceptSelect={runSearch}
        />
      ) : (
        <div className="space-y-4">
          <p className="text-center text-sm text-muted-foreground">
            Or pick a topic to explore
          </p>
          <CategoryBrowser onPick={runSearch} />
        </div>
      )}
    </div>
  );
}
