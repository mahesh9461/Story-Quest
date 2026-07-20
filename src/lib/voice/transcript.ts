/**
 * Pure helpers for hands-free voice timing / filtering.
 * Kept free of React so they can be unit-tested with node:test.
 */

/** Open-ended search phrases — wait for a short pause so the topic is complete. */
export const OPEN_ENDED_SEARCH_RE =
  /(?:search|explore|learn|find|look up|tell me about|teach me)(?:\s+(?:for|about))?\s+.+|\bstudy\s+(?!in\s+depth\b).+/;

/** Bare search verbs with no topic yet — must NOT snap-commit. */
export const SEARCH_VERB_ONLY_RE =
  /^(?:(?:open|go to)\s+)?(?:search|explore|learn|find|browse|look up|tell me about|teach me|study)(?:\s+(?:for|about))?$/;

/** Phrases that should always interrupt TTS (never treated as echo). */
export const INTERRUPT_PRIORITY_RE =
  /\b(stop|pause|quiet|silence|shut up|be quiet|enough|stop talking|stop reading|hold on|search|explore|learn|find|look up|tell me about|teach me|study|test me|quiz|dashboard|home|goodbye)\b/;

export const DEDUPE_MS = 1600;
/** Only treat STT as echo while TTS is playing or shortly after it starts. */
export const ECHO_WINDOW_MS = 2800;
/**
 * After bare "explore" / "search", Web Speech often finalizes the topic as a
 * second utterance ("angular"). Keep listening for that topic this long.
 */
export const AWAIT_TOPIC_MS = 5000;

export function normalizeVoiceText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s']/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isSearchVerbOnly(text: string): boolean {
  return SEARCH_VERB_ONLY_RE.test(normalizeVoiceText(text));
}

export function isOpenEndedSearch(text: string): boolean {
  return OPEN_ENDED_SEARCH_RE.test(normalizeVoiceText(text));
}

/** Ignore STT that is just hearing our own TTS through the speakers. */
export function isLikelyEcho(heard: string, spoken: string): boolean {
  const h = normalizeVoiceText(heard);
  const s = normalizeVoiceText(spoken);
  if (!h || !s || h.length < 2) return false;
  if (s.includes(h)) return true;
  const hw = h.split(" ").filter(Boolean);
  const sw = new Set(s.split(" ").filter(Boolean));
  if (hw.length === 0) return false;
  let overlap = 0;
  for (const w of hw) if (sw.has(w)) overlap += 1;
  return overlap / hw.length >= 0.65;
}

/**
 * Echo filter with a time window + interrupt exceptions.
 * Search / stop phrases are never dropped as echo so barge-in and new topics work.
 */
export function shouldIgnoreAsEcho(args: {
  heard: string;
  spoken: string;
  speaking: boolean;
  spokenAt: number;
  now?: number;
}): boolean {
  const { heard, spoken, speaking, spokenAt } = args;
  const now = args.now ?? Date.now();
  const t = normalizeVoiceText(heard);
  if (!t) return false;

  // Never block stop / search / navigation interrupts.
  if (INTERRUPT_PRIORITY_RE.test(t)) return false;

  const withinWindow =
    speaking || (spokenAt > 0 && now - spokenAt < ECHO_WINDOW_MS);
  if (!withinWindow) return false;

  return isLikelyEcho(t, spoken);
}

/**
 * Short commands can snap on the first solid interim match.
 * Bare "explore" / open-ended "explore …" must wait for a pause (or more words).
 */
export function isSnapReady(
  text: string,
  opts: { matchesCommand: boolean; hasAnchoredExactMatch: boolean }
): boolean {
  const t = normalizeVoiceText(text);
  if (!t || !opts.matchesCommand) return false;
  if (isOpenEndedSearch(t)) return false;
  if (isSearchVerbOnly(t)) return false;

  const words = t.split(" ").filter(Boolean);
  if (words.length > 5) return false;
  if (opts.hasAnchoredExactMatch) return true;
  return words.length <= 4;
}

/**
 * Dedupe finals that restate an interim we already handled —
 * but NEVER drop "explore black holes" after a bare "explore",
 * and NEVER drop a longer topic after a shorter mid-phrase commit
 * (e.g. "explore black" → "explore black holes").
 */
export function wasRecentlyHandled(
  text: string,
  prev: { text: string; at: number },
  now = Date.now(),
  dedupeMs = DEDUPE_MS
): boolean {
  const t = normalizeVoiceText(text);
  if (!prev.text || now - prev.at > dedupeMs) return false;
  if (t === prev.text) return true;

  // Bare verb then topic: this is a NEW command, not a duplicate.
  if (isSearchVerbOnly(prev.text) && t.startsWith(`${prev.text} `)) {
    return false;
  }

  // Longer search topic after a shorter one — user kept talking.
  const prevTopic = extractSearchTopic(prev.text);
  const nextTopic = extractSearchTopic(t);
  if (
    prevTopic &&
    nextTopic &&
    nextTopic !== prevTopic &&
    (nextTopic.startsWith(`${prevTopic} `) || prevTopic.startsWith(`${nextTopic} `))
  ) {
    // Prefer the longer topic; don't treat it as a re-hear.
    if (nextTopic.length > prevTopic.length) return false;
  }

  // Final often lightly extends the interim we already acted on.
  if (t.startsWith(prev.text) && t.length - prev.text.length <= 12) return true;
  if (prev.text.startsWith(t) && prev.text.length - t.length <= 8) return true;
  return false;
}

/** Extract topic from a search-style utterance, if present. */
export function extractSearchTopic(text: string): string | null {
  const t = normalizeVoiceText(text);
  const m = t.match(
    /(?:search|explore|learn|find|look up|tell me about|study|teach me)(?:\s+(?:for|about))?\s+(.+)/
  );
  const topic = m?.[1]?.trim();
  if (!topic || isSearchVerbOnly(t)) return null;
  // Avoid stealing "study in depth".
  if (/^in\s+depth\b/.test(topic)) return null;
  // Strip leading filler STT often inserts: "explore uh angular" → "angular"
  return topic.replace(/^(uh|um|like|please|the|a|an)\s+/i, "").trim() || null;
}

const CONTROL_ONLY_RE =
  /^(home|dashboard|help|stop|quiet|silence|goodbye|good bye|next|retry|commands|options list|sign in|log in|login)$/;

/**
 * A follow-up utterance that can complete a pending "explore …" after the verb
 * was finalized alone (common Web Speech split: "explore" then "angular").
 */
export function isPlausibleTopicFollowUp(text: string): boolean {
  const t = normalizeVoiceText(text);
  if (!t || isSearchVerbOnly(t)) return false;
  if (CONTROL_ONLY_RE.test(t)) return false;
  if (extractSearchTopic(t)) return true; // "explore angular" still fine
  const words = t.split(" ").filter(Boolean);
  if (words.length < 1 || words.length > 10) return false;
  // Reject obvious non-topics
  if (/^(yes|no|ok|okay|thanks|thank you)$/.test(t)) return false;
  return true;
}

/** Resolve a topic from either a full phrase or a pending-verb follow-up. */
export function resolveSearchTopic(
  text: string,
  pendingVerbAt: number | null,
  now = Date.now(),
  awaitMs = AWAIT_TOPIC_MS
): string | null {
  const direct = extractSearchTopic(text);
  if (direct) return direct;
  if (pendingVerbAt == null || now - pendingVerbAt > awaitMs) return null;
  if (!isPlausibleTopicFollowUp(text)) return null;
  // Follow-up is the topic itself (e.g. just "angular")
  if (isSearchVerbOnly(text)) return null;
  return normalizeVoiceText(text);
}
