import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  extractSearchTopic,
  isPlausibleTopicFollowUp,
  isSearchVerbOnly,
  isSnapReady,
  resolveSearchTopic,
  shouldIgnoreAsEcho,
  wasRecentlyHandled,
} from "./transcript";

describe("isSearchVerbOnly", () => {
  it("detects bare explore / search", () => {
    assert.equal(isSearchVerbOnly("explore"), true);
    assert.equal(isSearchVerbOnly("search"), true);
    assert.equal(isSearchVerbOnly("look up"), true);
    assert.equal(isSearchVerbOnly("tell me about"), true);
  });

  it("rejects explore + topic", () => {
    assert.equal(isSearchVerbOnly("explore black holes"), false);
    assert.equal(isSearchVerbOnly("search for photosynthesis"), false);
  });
});

describe("isSnapReady", () => {
  it("does not snap on bare explore (waits for topic)", () => {
    assert.equal(
      isSnapReady("explore", {
        matchesCommand: true,
        hasAnchoredExactMatch: true,
      }),
      false
    );
  });

  it("does not snap mid open-ended search", () => {
    assert.equal(
      isSnapReady("explore black holes", {
        matchesCommand: true,
        hasAnchoredExactMatch: false,
      }),
      false
    );
  });

  it("snaps short control commands", () => {
    assert.equal(
      isSnapReady("stop", {
        matchesCommand: true,
        hasAnchoredExactMatch: false,
      }),
      true
    );
    assert.equal(
      isSnapReady("a", {
        matchesCommand: true,
        hasAnchoredExactMatch: true,
      }),
      true
    );
  });
});

describe("wasRecentlyHandled", () => {
  const now = 10_000;

  it("dedupes exact repeats", () => {
    assert.equal(
      wasRecentlyHandled("explore black holes", { text: "explore black holes", at: now - 100 }, now),
      true
    );
  });

  it("does NOT drop topic after bare explore snap", () => {
    // This was the production bug: interim "explore" marked handled, then
    // "explore black holes" was discarded because it starts with "explore".
    assert.equal(
      wasRecentlyHandled(
        "explore black holes",
        { text: "explore", at: now - 200 },
        now
      ),
      false
    );
  });

  it("does NOT drop longer topic after mid-phrase commit", () => {
    // Pause mid-utterance can commit "explore black"; the full phrase must still win.
    assert.equal(
      wasRecentlyHandled(
        "explore black holes",
        { text: "explore black", at: now - 300 },
        now
      ),
      false
    );
  });

  it("still dedupes light extensions of full commands", () => {
    assert.equal(
      wasRecentlyHandled(
        "go to dashboard please",
        { text: "go to dashboard", at: now - 100 },
        now
      ),
      true
    );
  });
});

describe("shouldIgnoreAsEcho", () => {
  const spoken =
    "photosynthesis is how plants make food from sunlight key takeaways plants convert light";

  it("blocks speaker bleed while TTS is playing", () => {
    assert.equal(
      shouldIgnoreAsEcho({
        heard: "plants convert light",
        spoken,
        speaking: true,
        spokenAt: Date.now(),
      }),
      true
    );
  });

  it("never blocks explore / stop / pause even during TTS", () => {
    assert.equal(
      shouldIgnoreAsEcho({
        heard: "explore gravity",
        spoken,
        speaking: true,
        spokenAt: Date.now(),
      }),
      false
    );
    assert.equal(
      shouldIgnoreAsEcho({
        heard: "stop",
        spoken,
        speaking: true,
        spokenAt: Date.now(),
      }),
      false
    );
    assert.equal(
      shouldIgnoreAsEcho({
        heard: "pause",
        spoken,
        speaking: true,
        spokenAt: Date.now(),
      }),
      false
    );
    assert.equal(
      shouldIgnoreAsEcho({
        heard: "stop talking",
        spoken,
        speaking: true,
        spokenAt: Date.now(),
      }),
      false
    );
  });

  it("does not filter after echo window ends", () => {
    assert.equal(
      shouldIgnoreAsEcho({
        heard: "plants convert light",
        spoken,
        speaking: false,
        spokenAt: 1,
        now: 1 + 10_000,
      }),
      false
    );
  });
});

describe("extractSearchTopic", () => {
  it("pulls topic from explore phrases", () => {
    assert.equal(extractSearchTopic("explore black holes"), "black holes");
    assert.equal(extractSearchTopic("explore angular"), "angular");
    assert.equal(extractSearchTopic("search for react hooks"), "react hooks");
    assert.equal(extractSearchTopic("tell me about photosynthesis"), "photosynthesis");
  });

  it("returns null for bare verbs / study in depth", () => {
    assert.equal(extractSearchTopic("explore"), null);
    assert.equal(extractSearchTopic("study in depth"), null);
  });
});

describe("resolveSearchTopic (split STT: explore + angular)", () => {
  const now = 50_000;

  it("resolves full phrase in one utterance", () => {
    assert.equal(resolveSearchTopic("explore angular", null, now), "angular");
  });

  it("resolves topic-only follow-up after bare explore", () => {
    assert.equal(isPlausibleTopicFollowUp("angular"), true);
    assert.equal(
      resolveSearchTopic("angular", now - 500, now),
      "angular"
    );
  });

  it("ignores topic follow-up when pending expired", () => {
    assert.equal(
      resolveSearchTopic("angular", now - 10_000, now),
      null
    );
  });

  it("ignores control words as follow-ups", () => {
    assert.equal(resolveSearchTopic("stop", now - 200, now), null);
    assert.equal(resolveSearchTopic("dashboard", now - 200, now), null);
  });
});
