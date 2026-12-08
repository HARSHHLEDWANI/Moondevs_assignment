import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from "lz-string";
import { z } from "zod";
import { YOUTUBE_ID } from "./youtube";

/*
 * Release-page payloads live entirely in the URL: zod-validate -> JSON -> lz-string.
 * No database: the link IS the data. Short keys keep the URL compact.
 */

export const RELEASE_LIMITS = {
  title: 100,
  description: 1500, // keeps share URLs a reasonable length
  credits: 600,
  url: 500,
  linkLabel: 30,
  links: 4,
  hashtags: 15,
  encoded: 8000, // reject absurd inputs before decompressing
} as const;

/** Only http(s) URLs: blocks javascript:, data:, vbscript:, file:, etc. */
export function isSafeHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

/** "open.spotify.com/x" -> "https://open.spotify.com/x". Leaves other schemes alone so they fail validation. */
export function normalizeUrl(value: string): string {
  const v = value.trim();
  if (!v) return v;
  // Has a scheme ("x://" or a known non-hierarchical one) -> leave it for validation to accept or reject.
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(v) || /^(javascript|data|vbscript|file|blob|about|mailto|tel):/i.test(v)) return v;
  return `https://${v}`;
}

const safeUrl = z
  .string()
  .trim()
  .max(RELEASE_LIMITS.url, "URL is too long")
  .refine(isSafeHttpUrl, "Must be an http:// or https:// link");

export const ReleaseSchema = z.object({
  v: z.literal(1), // payload version, for future format changes
  t: z.string().trim().min(1, "Title is required").max(RELEASE_LIMITS.title),
  y: z.string().regex(YOUTUBE_ID, "Invalid YouTube video ID"),
  d: z.string().max(RELEASE_LIMITS.description).optional(),
  c: z.string().max(RELEASE_LIMITS.credits).optional(),
  i: safeUrl.optional(), // cover image
  h: z.array(z.string().max(100)).max(RELEASE_LIMITS.hashtags).optional(),
  l: z
    .array(z.object({ n: z.string().trim().min(1).max(RELEASE_LIMITS.linkLabel), u: safeUrl }))
    .max(RELEASE_LIMITS.links)
    .optional(),
});

export type Release = z.infer<typeof ReleaseSchema>;

/** Truncate to a code-point budget with an ellipsis (never splits a surrogate pair). */
export function clip(s: string, max: number): string {
  const chars = Array.from(s);
  return chars.length <= max ? s : chars.slice(0, max - 1).join("").trimEnd() + "…";
}

/** Validates and encodes. Throws a ZodError if the payload is invalid. */
export function encodeRelease(release: Release): string {
  const valid = ReleaseSchema.parse(release);
  return compressToEncodedURIComponent(JSON.stringify(valid));
}

/** Decodes and validates. Returns null for anything malformed, tampered with or unsafe. */
export function decodeRelease(data: string): Release | null {
  if (!data || data.length > RELEASE_LIMITS.encoded) return null;
  // Route params may arrive percent-decoded or not; the lz alphabet survives either way.
  let raw = data;
  try {
    raw = decodeURIComponent(data);
  } catch {
    /* keep as-is */
  }
  try {
    const json = decompressFromEncodedURIComponent(raw);
    if (!json || json.length > 20_000) return null;
    const parsed = ReleaseSchema.safeParse(JSON.parse(json));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
