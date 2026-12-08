import { LIMITS, type GenerateOutput, type LlmOutput } from "./schemas";

/*
 * Deterministic clean-up of LLM output. Pure functions, used by the server
 * (post-processing) and the client (char counts, "copy all" text) so both
 * always agree on what a number means.
 */

/** Character count as a human would see it (code points, not UTF-16 units). */
export function charCount(s: string): number {
  return Array.from(s).length;
}

/** YouTube rejects "<" and ">" in titles, descriptions and tags. */
function stripForbidden(s: string): string {
  // Drop whole HTML-like tags first ("<b>x</b>" -> "x"), then any stray brackets.
  return s.replace(/<\/?[a-z][^<>]*>/gi, "").replace(/[<>]/g, "");
}

function oneLine(s: string): string {
  return stripForbidden(s).replace(/\s+/g, " ").trim();
}

/** Keep line breaks, trim each line's trailing spaces, collapse 3+ blank lines. */
function multiLine(s: string): string {
  return stripForbidden(s)
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function processTitles(raw: LlmOutput["titles"]): GenerateOutput["titles"] {
  const seen = new Set<string>();
  const out: GenerateOutput["titles"] = [];
  for (const t of raw) {
    // Models sometimes wrap titles in quotes; strip one matching pair.
    const text = oneLine(t.text).replace(/^(["'“”‘’])(.*)\1$|^“(.*)”$/u, "$2$3").trim();
    const chars = charCount(text);
    if (!text || chars > LIMITS.titleHard) continue;
    const key = text.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ text, angle: t.angle, chars });
  }
  return out.slice(0, 8);
}

/** "#Lo-Fi Beats!" -> "#LoFiBeats". Keeps any script's letters, digits and combining marks (Devanagari). */
export function normalizeHashtag(raw: string): string | null {
  const body = raw.replace(/[^\p{L}\p{N}\p{M}_]/gu, "");
  // Must contain at least one letter; YouTube ignores digit-only hashtags.
  if (!/\p{L}/u.test(body) || charCount(body) > 100) return null;
  return `#${body}`;
}

export function processHashtags(raw: LlmOutput["hashtags"]): GenerateOutput["hashtags"] {
  const seen = new Set<string>();
  let budget: number = LIMITS.hashtags;
  const take = (list: string[], max: number) => {
    const out: string[] = [];
    for (const r of list) {
      if (out.length >= max || budget <= 0) break;
      const tag = normalizeHashtag(r);
      if (!tag) continue;
      const key = tag.toLocaleLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(tag);
      budget--;
    }
    return out;
  };
  const primary = take(raw.primary, 3);
  // If dedupe/normalisation emptied a primary slot, promote from broad, then niche.
  if (primary.length < 3) primary.push(...take(raw.broad, 3 - primary.length));
  if (primary.length < 3) primary.push(...take(raw.niche, 3 - primary.length));
  // Share what's left fairly so a long `broad` list can't crowd out every niche tag.
  const nicheReserve = Math.min(raw.niche.length, Math.floor(budget / 2));
  const broad = take(raw.broad, budget - nicheReserve);
  const niche = take(raw.niche, LIMITS.hashtags);
  return { primary, broad, niche };
}

/** How YouTube counts the tag field: separating commas, plus quotes around multi-word tags. */
function tagCost(tag: string, isFirst: boolean): number {
  return charCount(tag) + (isFirst ? 0 : 1) + (tag.includes(" ") ? 2 : 0);
}

export function tagsLength(tags: string[]): number {
  return tags.reduce((sum, t, i) => sum + tagCost(t, i === 0), 0);
}

/** Tags are SEO keywords: no "#", no commas (YouTube splits on them), deduped, 500-char total. */
export function processTags(raw: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  let total = 0;
  for (const r of raw) {
    const tag = oneLine(r.replace(/[#,]/g, " "));
    if (!tag || charCount(tag) > 100) continue;
    const key = tag.toLocaleLowerCase();
    if (seen.has(key)) continue;
    const cost = tagCost(tag, out.length === 0);
    if (total + cost > LIMITS.tagsTotal) continue;
    seen.add(key);
    out.push(tag);
    total += cost;
  }
  return out;
}

export function hashtagLine(h: GenerateOutput["hashtags"]): string {
  return [...h.primary, ...h.broad, ...h.niche].join(" ");
}

/**
 * The exact text the user pastes into YouTube: hook, body, credits, CTA, then
 * hashtags last (YouTube shows the first 3 description hashtags above the title).
 */
export function assembleDescription(d: GenerateOutput["description"], h?: GenerateOutput["hashtags"]): string {
  const parts = [d.hook, d.body, d.credits, d.cta];
  if (h) parts.push(hashtagLine(h));
  return parts.map((p) => p.trim()).filter(Boolean).join("\n\n");
}

export function processDescription(
  raw: LlmOutput["description"],
  hashtags: GenerateOutput["hashtags"],
): GenerateOutput["description"] {
  const d = {
    hook: multiLine(raw.hook),
    body: multiLine(raw.body),
    credits: multiLine(raw.credits),
    cta: multiLine(raw.cta),
  };
  // Enforce YouTube's 5000-char limit on the full pasted text by trimming the body.
  const over = charCount(assembleDescription(d, hashtags)) - LIMITS.description;
  if (over > 0) {
    const body = Array.from(d.body);
    d.body = body.slice(0, Math.max(0, body.length - over - 1)).join("").trimEnd() + "…";
  }
  return d;
}

/** Run every section through post-processing. Idempotent, so merged results can be re-processed. */
export function postProcess(raw: LlmOutput): GenerateOutput {
  const hashtags = processHashtags(raw.hashtags);
  return {
    titles: processTitles(raw.titles),
    description: processDescription(raw.description, hashtags),
    hashtags,
    tags: processTags(raw.tags),
  };
}
