/**
 * End-to-end simulation of the hands-free voice pipeline.
 * Models interim stability (commit only after speech stops changing).
 *
 * Run: npx tsx scripts/simulate-voice-flow.ts
 */
import assert from "node:assert/strict";

import {
  extractSearchTopic,
  isSnapReady,
  shouldIgnoreAsEcho,
  wasRecentlyHandled,
} from "../src/lib/voice/transcript";

type Action =
  | { type: "navigate"; path: string }
  | { type: "stop" }
  | { type: "none" };

const COMMIT_MS = 420;

function resolveCommand(utterance: string): Action {
  const t = utterance.toLowerCase().trim();
  if (/\b(stop|quiet|silence)\b/.test(t)) return { type: "stop" };
  const topic = extractSearchTopic(t);
  if (topic) {
    return {
      type: "navigate",
      path: `/explore?topic=${encodeURIComponent(topic)}`,
    };
  }
  if (/^(open |go to )?(explore|browse)$/.test(t)) {
    return { type: "navigate", path: "/explore" };
  }
  return { type: "none" };
}

/**
 * Steps are interim updates. A commit happens when either:
 * - snap-ready short command, or
 * - OPEN_ENDED silence of COMMIT_MS with no further changes.
 */
function simulateSession(
  steps: { heard: string; speaking?: boolean; spoken?: string; gapMs?: number }[]
) {
  let lastHandled = { text: "", at: 0 };
  let speaking = false;
  let spoken = "";
  let spokenAt = 0;
  let pending = "";
  let pendingAt = 0;
  const actions: Action[] = [];
  let now = 1_000;

  const tryCommit = (heard: string) => {
    if (shouldIgnoreAsEcho({ heard, spoken, speaking, spokenAt, now })) {
      return;
    }
    if (wasRecentlyHandled(heard, lastHandled, now)) {
      actions.push({ type: "none" });
      return;
    }

    const action = resolveCommand(heard);
    if (action.type === "none") return;

    if (speaking) speaking = false; // barge-in
    lastHandled = { text: heard.toLowerCase().trim(), at: now };
    actions.push(action);
  };

  for (const step of steps) {
    now += step.gapMs ?? 100;
    if (step.speaking !== undefined) speaking = step.speaking;
    if (step.spoken !== undefined) {
      spoken = step.spoken;
      spokenAt = now;
    }

    const heard = step.heard;
    const snap = isSnapReady(heard, {
      matchesCommand: true,
      hasAnchoredExactMatch: /^(open |go to )?(explore|browse)$/.test(heard),
    });

    if (snap) {
      pending = "";
      tryCommit(heard);
      continue;
    }

    // Open-ended / growing phrase — reset stability timer.
    pending = heard;
    pendingAt = now;
  }

  // Final silence after last interim — commit pending (like INTERIM timer).
  if (pending) {
    now += COMMIT_MS;
    tryCommit(pending);
  }

  return actions.filter((a, i, arr) => {
    // Collapse consecutive "none"
    if (a.type === "none" && arr[i - 1]?.type === "none") return false;
    return true;
  });
}

function main() {
  console.log("Simulating hands-free voice flows…\n");

  // 1) Continuous speech — only final topic commits
  const searchFlow = simulateSession([
    { heard: "explore", gapMs: 80 },
    { heard: "explore black", gapMs: 80 },
    { heard: "explore black holes", gapMs: 80 },
  ]);
  console.log("1) explore → explore black holes:", searchFlow);
  assert.deepEqual(searchFlow, [
    { type: "navigate", path: "/explore?topic=black%20holes" },
  ]);
  console.log("   ✓ searches full topic after silence\n");

  // 2) Mid-phrase pause commits short topic; longer follow-up must still win
  const midPause = simulateSession([
    { heard: "explore", gapMs: 80 },
    { heard: "explore black", gapMs: 80 },
  ]);
  // force commit of "explore black"
  assert.equal(
    (midPause[0] as { path: string }).path,
    "/explore?topic=black"
  );
  // then user continues
  let lastHandled = {
    text: "explore black",
    at: Date.now(),
  };
  assert.equal(
    wasRecentlyHandled("explore black holes", lastHandled),
    false,
    "longer topic must not be deduped"
  );
  const topic2 = extractSearchTopic("explore black holes");
  assert.equal(topic2, "black holes");
  console.log("2) mid-pause + continue ✓ longer topic still accepted\n");

  // 3) TTS interrupt + second topic
  const narration =
    "black holes bend spacetime. key takeaways light cannot escape";
  assert.equal(
    shouldIgnoreAsEcho({
      heard: "black holes bend spacetime",
      spoken: narration,
      speaking: true,
      spokenAt: Date.now(),
    }),
    true
  );
  assert.equal(
    shouldIgnoreAsEcho({
      heard: "stop",
      spoken: narration,
      speaking: true,
      spokenAt: Date.now(),
    }),
    false
  );
  assert.equal(
    shouldIgnoreAsEcho({
      heard: "explore gravity",
      spoken: narration,
      speaking: true,
      spokenAt: Date.now(),
    }),
    false
  );
  const interruptFlow = simulateSession([
    { heard: "explore black holes", gapMs: 80 },
    {
      heard: "stop",
      speaking: true,
      spoken: narration,
      gapMs: 200,
    },
    { heard: "explore gravity", speaking: false, spoken: "", gapMs: 200 },
  ]);
  console.log("3) stop + explore gravity:", interruptFlow);
  assert.ok(interruptFlow.some((a) => a.type === "stop"));
  assert.ok(
    interruptFlow.some(
      (a) => a.type === "navigate" && a.path.includes("gravity")
    )
  );
  console.log("   ✓ barge-in stop + second topic search\n");

  console.log("All voice flow simulations passed.");
}

main();
