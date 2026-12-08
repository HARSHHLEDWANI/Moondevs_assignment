"use client";

import { assembleDescription, charCount, hashtagLine, tagsLength } from "@/lib/postprocess";
import { LIMITS, type GenerateOutput, type Section } from "@/lib/schemas";
import { Card, CopyButton, GhostButton, Skeleton } from "./ui";

type RegenProps = {
  onRegenerate: (s: Exclude<Section, "all">) => void;
  busySection: Section | null;
};

function RegenButton({ section, onRegenerate, busySection }: RegenProps & { section: Exclude<Section, "all"> }) {
  return (
    <GhostButton
      onClick={() => onRegenerate(section)}
      disabled={busySection !== null}
      busy={busySection === section}
    >
      ↻ Regenerate
    </GhostButton>
  );
}

function SectionError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="mb-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
      {message}
    </p>
  );
}

const ANGLE_STYLES: Record<string, string> = {
  curiosity: "text-sky-300 border-sky-400/30",
  emotional: "text-pink-300 border-pink-400/30",
  keyword: "text-emerald-300 border-emerald-400/30",
  story: "text-violet-300 border-violet-400/30",
  bold: "text-orange-300 border-orange-400/30",
};

export function charTone(n: number) {
  if (n > LIMITS.titleHard) return "text-red-400";
  if (n > LIMITS.titleSoft) return "text-amber-400";
  return "text-muted";
}

/* ---------- Titles ---------- */

export function TitlesCard({
  titles,
  selected,
  onSelect,
  error,
  ...regen
}: RegenProps & { titles: GenerateOutput["titles"]; selected: number; onSelect: (i: number) => void; error?: string }) {
  const busy = regen.busySection === "titles";
  return (
    <Card
      title="Titles"
      subtitle={`Pick one for your release page. Search results truncate after ~${LIMITS.titleSoft} characters.`}
      actions={<RegenButton section="titles" {...regen} />}
      busy={busy}
    >
      <SectionError message={error} />
      {busy ? (
        <SkeletonList rows={6} h="h-16" />
      ) : (
        <fieldset className="min-w-0 space-y-2">
          <legend className="sr-only">Choose a title</legend>
          {titles.map((t, i) => {
            const n = charCount(t.text);
            return (
              <div
                key={`${i}-${t.text}`}
                className="flex items-start gap-3 rounded-xl border border-border bg-surface p-3 transition has-checked:border-accent/70 has-checked:bg-accent/10"
              >
                <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
                  <input
                    type="radio"
                    name="title"
                    checked={selected === i}
                    onChange={() => onSelect(i)}
                    className="mt-1 size-4 shrink-0 accent-accent"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block break-words leading-snug">{t.text}</span>
                    <span className="mt-2 flex items-center gap-2 text-xs">
                      <span className={`rounded-full border px-2 py-0.5 capitalize ${ANGLE_STYLES[t.angle] ?? "text-muted border-border"}`}>
                        {t.angle}
                      </span>
                      <span className={`tabular-nums ${charTone(n)}`} title="Characters (60 soft / 100 hard limit)">
                        {n}/{LIMITS.titleHard}
                      </span>
                    </span>
                  </span>
                </label>
                <CopyButton text={t.text} />
              </div>
            );
          })}
        </fieldset>
      )}
    </Card>
  );
}

/* ---------- Description ---------- */

export function DescriptionCard({
  description,
  hashtags,
  error,
  ...regen
}: RegenProps & { description: GenerateOutput["description"]; hashtags: GenerateOutput["hashtags"]; error?: string }) {
  const busy = regen.busySection === "description";
  const full = assembleDescription(description, hashtags);
  const total = charCount(full);
  return (
    <Card
      title="Description"
      subtitle={
        <>
          <span className={total > LIMITS.description ? "text-red-400" : ""}>
            <span className="tabular-nums">{total.toLocaleString()}</span> / {LIMITS.description.toLocaleString()} characters
          </span>{" "}
          · copy-all includes hashtags at the end
        </>
      }
      actions={
        <>
          <RegenButton section="description" {...regen} />
          <CopyButton text={full} label="Copy all" />
        </>
      }
      busy={busy}
    >
      <SectionError message={error} />
      {busy ? (
        <div className="space-y-3">
          <Skeleton className="h-16" />
          <Skeleton className="h-28" />
          <Skeleton className="h-12" />
        </div>
      ) : (
        <div className="space-y-4 text-sm leading-relaxed">
          <div className="rounded-xl border border-accent/40 bg-accent/10 p-3">
            <p className="mb-1 text-[11px] uppercase tracking-widest text-accent">Above the fold · visible before “…more”</p>
            <p className="whitespace-pre-wrap break-words">{description.hook}</p>
          </div>
          <div className="flex items-center gap-3 text-xs text-muted">
            <span className="h-px flex-1 bg-border" />
            …more
            <span className="h-px flex-1 bg-border" />
          </div>
          <DescPart label="Body" text={description.body} />
          <DescPart label="Credits" text={description.credits} />
          <DescPart label="Call to action" text={description.cta} />
        </div>
      )}
    </Card>
  );
}

function DescPart({ label, text }: { label: string; text: string }) {
  if (!text) return null;
  return (
    <div>
      <p className="mb-1 text-[11px] uppercase tracking-widest text-muted">{label}</p>
      <p className="whitespace-pre-wrap break-words text-fg/90">{text}</p>
    </div>
  );
}

/* ---------- Hashtags ---------- */

export function HashtagsCard({
  hashtags,
  error,
  ...regen
}: RegenProps & { hashtags: GenerateOutput["hashtags"]; error?: string }) {
  const busy = regen.busySection === "hashtags";
  const count = hashtags.primary.length + hashtags.broad.length + hashtags.niche.length;
  return (
    <Card
      title="Hashtags"
      subtitle={`${count} / ${LIMITS.hashtags} — YouTube ignores all hashtags if there are more than ${LIMITS.hashtags}.`}
      actions={
        <>
          <RegenButton section="hashtags" {...regen} />
          <CopyButton text={hashtagLine(hashtags)} label="Copy all" />
        </>
      }
      busy={busy}
    >
      <SectionError message={error} />
      {busy ? (
        <SkeletonList rows={3} h="h-8" />
      ) : (
        <div className="space-y-4">
          <div>
            <p className="mb-2 text-xs text-muted">
              <span className="text-accent">Primary</span> · the first 3 are shown above the title
            </p>
            <Chips tags={hashtags.primary} primary />
          </div>
          {hashtags.broad.length > 0 && (
            <div>
              <p className="mb-2 text-xs text-muted">Broad</p>
              <Chips tags={hashtags.broad} />
            </div>
          )}
          {hashtags.niche.length > 0 && (
            <div>
              <p className="mb-2 text-xs text-muted">Niche</p>
              <Chips tags={hashtags.niche} />
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

function Chips({ tags, primary }: { tags: string[]; primary?: boolean }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {tags.map((t) => (
        <li
          key={t}
          className={`rounded-full border px-3 py-1 text-sm break-all ${
            primary ? "border-accent/60 bg-accent/15 text-fg" : "border-border bg-surface text-fg/85"
          }`}
        >
          {t}
        </li>
      ))}
    </ul>
  );
}

/* ---------- Tags ---------- */

export function TagsCard({ tags, busy }: { tags: string[]; busy: boolean }) {
  const text = tags.join(", ");
  return (
    <Card
      title="Tags"
      subtitle={`SEO keywords for YouTube Studio's Tags field (${tagsLength(tags)} / ${LIMITS.tagsTotal} chars). Refreshed with the description.`}
      actions={<CopyButton text={text} />}
      busy={busy}
    >
      {busy ? <Skeleton className="h-16" /> : <p className="break-words text-sm leading-relaxed text-fg/85">{text || "—"}</p>}
    </Card>
  );
}

/* ---------- Loading skeleton for a full generation ---------- */

function SkeletonList({ rows, h }: { rows: number; h: string }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className={h} />
      ))}
    </div>
  );
}

export function ResultsSkeleton() {
  return (
    <div className="space-y-4" aria-hidden>
      {["Titles", "Description", "Hashtags"].map((t) => (
        <div key={t} className="rounded-2xl border border-border bg-surface/80 p-5">
          <p className="mb-4 font-display text-2xl text-muted/50">{t}</p>
          <SkeletonList rows={t === "Titles" ? 6 : 3} h={t === "Titles" ? "h-14" : "h-8"} />
        </div>
      ))}
    </div>
  );
}
