"use client";

import { useState } from "react";
import type { GenerateOutput } from "@/lib/schemas";
import { clip, encodeRelease, isSafeHttpUrl, normalizeUrl, RELEASE_LIMITS, type Release } from "@/lib/share";
import { parseYouTubeId } from "@/lib/youtube";
import { Card, copyText, Field, inputClass, useToast } from "./ui";

type LinkRow = { label: string; url: string };
type Errors = Partial<Record<"title" | "youtube" | "cover" | "credits" | `link${number}`, string>>;

const LINK_PLACEHOLDERS = ["Spotify", "Instagram", "Apple Music", "Website"];
// inputClass has w-full, which would override the fixed widths in the link row.
const rowInputClass = inputClass.replace("w-full ", "");

/** Friendly default label from a URL's host, e.g. open.spotify.com -> "Spotify". */
function labelFromUrl(url: string): string {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    const known: Record<string, string> = {
      "open.spotify.com": "Spotify",
      "music.apple.com": "Apple Music",
      "instagram.com": "Instagram",
      "music.youtube.com": "YouTube Music",
      "soundcloud.com": "SoundCloud",
      "x.com": "X",
      "twitter.com": "X",
      "tiktok.com": "TikTok",
    };
    return clip(known[host] ?? host, RELEASE_LIMITS.linkLabel);
  } catch {
    return "Link";
  }
}

/**
 * Collects the release-page fields. `title` and `credits` are prefilled from
 * the generated package and re-synced when the user picks another title or
 * regenerates the description; YouTube URL, cover and links are kept.
 */
export function ReleasePanel({ result, title: selectedTitle }: { result: GenerateOutput; title: string }) {
  const toast = useToast();
  const generatedCredits = result.description.credits;
  const [title, setTitle] = useState(selectedTitle);
  const [youtube, setYoutube] = useState("");
  const [cover, setCover] = useState("");
  const [credits, setCredits] = useState(generatedCredits);
  const [links, setLinks] = useState<LinkRow[]>([{ label: "", url: "" }]);
  const [errors, setErrors] = useState<Errors>({});
  const [shareUrl, setShareUrl] = useState<string | null>(null);

  // Re-sync prefilled fields when their source changes (React's "adjust state on prop change" pattern).
  const [synced, setSynced] = useState({ title: selectedTitle, credits: generatedCredits });
  if (synced.title !== selectedTitle || synced.credits !== generatedCredits) {
    if (synced.title !== selectedTitle) setTitle(selectedTitle);
    if (synced.credits !== generatedCredits) setCredits(generatedCredits);
    setSynced({ title: selectedTitle, credits: generatedCredits });
    setShareUrl(null);
  }

  // Any edit invalidates a previously built link.
  const touch = <T,>(setter: (v: T) => void) => (v: T) => {
    setter(v);
    setShareUrl(null);
  };

  function build() {
    const errs: Errors = {};
    const t = title.trim();
    if (!t) errs.title = "Title is required";
    else if (Array.from(t).length > RELEASE_LIMITS.title) errs.title = `Max ${RELEASE_LIMITS.title} characters`;

    const id = parseYouTubeId(youtube);
    if (!youtube.trim()) errs.youtube = "Paste the YouTube link for this release";
    else if (!id) errs.youtube = "That doesn't look like a YouTube video link (watch, youtu.be, shorts or embed)";

    const coverUrl = normalizeUrl(cover);
    if (coverUrl && !isSafeHttpUrl(coverUrl)) errs.cover = "Must be an http:// or https:// image link";

    const outLinks: NonNullable<Release["l"]> = [];
    links.forEach((row, i) => {
      const url = normalizeUrl(row.url);
      if (!url && !row.label.trim()) return; // empty row: ignore
      if (!url) errs[`link${i}`] = "Add a URL or clear this row";
      else if (!isSafeHttpUrl(url) || url.length > RELEASE_LIMITS.url) errs[`link${i}`] = "Must be an http:// or https:// link";
      else outLinks.push({ n: clip(row.label.trim() || labelFromUrl(url), RELEASE_LIMITS.linkLabel), u: url });
    });

    setErrors(errs);
    if (Object.keys(errs).length > 0 || !id) {
      setShareUrl(null);
      document.getElementById(`rp-${Object.keys(errs)[0]}`)?.focus();
      return;
    }

    const description = [result.description.hook, result.description.body].map((s) => s.trim()).filter(Boolean).join("\n\n");
    const tags = [...result.hashtags.primary, ...result.hashtags.broad, ...result.hashtags.niche];
    const payload: Release = {
      v: 1,
      t,
      y: id,
      ...(description && { d: clip(description, RELEASE_LIMITS.description) }),
      ...(credits.trim() && { c: clip(credits.trim(), RELEASE_LIMITS.credits) }),
      ...(coverUrl && { i: coverUrl }),
      ...(tags.length && { h: tags.slice(0, RELEASE_LIMITS.hashtags) }),
      ...(outLinks.length && { l: outLinks }),
    };
    try {
      setShareUrl(`${window.location.origin}/r/${encodeRelease(payload)}`);
    } catch {
      setErrors({ title: "Couldn't build the link — please check the fields above." });
    }
  }

  return (
    <Card title="Make release page" subtitle="A shareable page with your video, description, credits and links. No sign-up: everything lives in the link.">
      <div className="space-y-4">
        <Field id="rp-title" label="Title" hint={`${Array.from(title).length}/${RELEASE_LIMITS.title}`} error={errors.title}>
          <input id="rp-title" className={inputClass} value={title} maxLength={RELEASE_LIMITS.title + 20} onChange={(e) => touch(setTitle)(e.target.value)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="rp-youtube" label="YouTube link" hint="required" error={errors.youtube}>
            <input
              id="rp-youtube"
              type="url"
              inputMode="url"
              className={inputClass}
              value={youtube}
              maxLength={500}
              placeholder="https://youtu.be/…"
              aria-invalid={!!errors.youtube}
              onChange={(e) => touch(setYoutube)(e.target.value)}
            />
          </Field>
          <Field id="rp-cover" label="Cover image URL" hint="optional" error={errors.cover}>
            <input
              id="rp-cover"
              type="url"
              inputMode="url"
              className={inputClass}
              value={cover}
              maxLength={RELEASE_LIMITS.url}
              placeholder="https://…/cover.jpg"
              aria-invalid={!!errors.cover}
              onChange={(e) => touch(setCover)(e.target.value)}
            />
          </Field>
        </div>
        <Field id="rp-credits" label="Credits" hint={`${Array.from(credits).length}/${RELEASE_LIMITS.credits}`} error={errors.credits}>
          <textarea
            id="rp-credits"
            rows={4}
            className={`${inputClass} resize-y`}
            value={credits}
            maxLength={RELEASE_LIMITS.credits}
            onChange={(e) => touch(setCredits)(e.target.value)}
          />
        </Field>

        <fieldset className="min-w-0">
          <legend className="mb-1.5 text-sm text-muted">Links <span className="text-xs text-muted/70">· up to {RELEASE_LIMITS.links}</span></legend>
          <div className="space-y-2">
            {links.map((row, i) => (
              <div key={i}>
                <div className="flex gap-2">
                  <input
                    aria-label={`Link ${i + 1} label`}
                    className={`${rowInputClass} w-28 shrink-0 sm:w-36`}
                    value={row.label}
                    maxLength={RELEASE_LIMITS.linkLabel}
                    placeholder={LINK_PLACEHOLDERS[i]}
                    onChange={(e) => touch(setLinks)(links.map((r, j) => (j === i ? { ...r, label: e.target.value } : r)))}
                  />
                  <input
                    id={`rp-link${i}`}
                    aria-label={`Link ${i + 1} URL`}
                    type="url"
                    inputMode="url"
                    className={`${rowInputClass} min-w-0 flex-1`}
                    value={row.url}
                    maxLength={RELEASE_LIMITS.url}
                    placeholder="https://…"
                    aria-invalid={!!errors[`link${i}`]}
                    onChange={(e) => touch(setLinks)(links.map((r, j) => (j === i ? { ...r, url: e.target.value } : r)))}
                  />
                  <button
                    type="button"
                    aria-label={`Remove link ${i + 1}`}
                    onClick={() => {
                      touch(setLinks)(links.length === 1 ? [{ label: "", url: "" }] : links.filter((_, j) => j !== i));
                      setErrors({});
                    }}
                    className="shrink-0 rounded-lg border border-border px-3 text-muted transition hover:border-red-400/50 hover:text-red-300"
                  >
                    ×
                  </button>
                </div>
                {errors[`link${i}`] && <p className="mt-1 text-xs text-red-400">{errors[`link${i}`]}</p>}
              </div>
            ))}
          </div>
          {links.length < RELEASE_LIMITS.links && (
            <button
              type="button"
              onClick={() => setLinks([...links, { label: "", url: "" }])}
              className="mt-2 text-xs text-accent hover:underline"
            >
              + Add link
            </button>
          )}
        </fieldset>

        <button
          type="button"
          onClick={build}
          className="w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-fg transition hover:brightness-110"
        >
          Make release page
        </button>

        {shareUrl && (
          <div className="rounded-xl border border-accent/40 bg-accent/10 p-3">
            <p className="mb-2 text-xs text-accent">Your release page is ready</p>
            <input
              readOnly
              aria-label="Share link"
              value={shareUrl}
              onFocus={(e) => e.currentTarget.select()}
              className={`${inputClass} font-mono text-xs`}
            />
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={async () => toast((await copyText(shareUrl)) ? "Share link copied" : "Couldn't copy — select the link manually")}
                className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-fg transition hover:brightness-110"
              >
                Copy share link
              </button>
              <a
                href={shareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg border border-border px-4 py-2 text-sm transition hover:border-accent/60"
              >
                Open page ↗
              </a>
              <span className="self-center text-xs text-muted">{shareUrl.length.toLocaleString()} chars</span>
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
