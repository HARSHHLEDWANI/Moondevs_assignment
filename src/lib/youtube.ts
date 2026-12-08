/** A YouTube video ID: exactly 11 chars of [A-Za-z0-9_-]. */
export const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

// Exact host match (after stripping a known subdomain) so "youtube.com.evil.com" is rejected.
const YOUTUBE_HOSTS = new Set(["youtube.com", "youtube-nocookie.com"]);

/**
 * Extract a video ID from:
 *   youtube.com/watch?v=ID · youtu.be/ID · youtube.com/shorts/ID · youtube.com/embed/ID
 *   (also m./music./www. subdomains, /live/ID, and a bare 11-char ID)
 * Returns null for anything else.
 */
export function parseYouTubeId(input: string): string | null {
  const s = input.trim();
  if (!s || s.length > 500) return null;
  if (YOUTUBE_ID.test(s)) return s;

  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;

  const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
  let id: string | null | undefined;
  if (host === "youtu.be") {
    id = url.pathname.split("/")[1];
  } else if (YOUTUBE_HOSTS.has(host)) {
    if (url.pathname === "/watch" || url.pathname === "/watch/") id = url.searchParams.get("v");
    else id = url.pathname.match(/^\/(?:shorts|embed|live|v)\/([^/]+)/)?.[1];
  }
  return id && YOUTUBE_ID.test(id) ? id : null;
}

export const embedUrl = (id: string) => `https://www.youtube-nocookie.com/embed/${id}?rel=0`;
export const thumbnailUrl = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
export const watchUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;
