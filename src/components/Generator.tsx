"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  GenerateInputSchema,
  GenerateOutputSchema,
  LIMITS,
  type GenerateInput,
  type GenerateOutput,
  type Kind,
  type Language,
  type Section,
} from "@/lib/schemas";
import { ReleasePanel } from "./ReleasePanel";
import { DescriptionCard, HashtagsCard, ResultsSkeleton, TagsCard, TitlesCard } from "./results";
import { Field, inputClass, Segmented, ToastProvider } from "./ui";

type FormState = {
  topic: string;
  kind: Kind;
  mood: string;
  language: Language;
  audience: string;
  artist: string;
};

const EMPTY: FormState = { topic: "", kind: "song", mood: "", language: "en", audience: "", artist: "" };

const EXAMPLES: { label: string; form: FormState }[] = [
  {
    label: "Lo-fi Mumbai night song",
    form: {
      topic: "A lo-fi song about missing the last metro home in Mumbai and walking through the rain",
      kind: "song",
      mood: "lo-fi, nostalgic",
      language: "en",
      audience: "late-night study crowd",
      artist: "Neon Monsoon",
    },
  },
  {
    label: "Hinglish sci-fi short",
    form: {
      topic: "Ek robot jo apni creator ki yaadon ko dhoondhne ek khaali shehar mein nikalta hai",
      kind: "short_film",
      mood: "emotional sci-fi",
      language: "hinglish",
      audience: "Gen Z India",
      artist: "",
    },
  },
  {
    label: "Hindi monsoon love song",
    form: {
      topic: "बारिश में पहली मुलाकात पर एक रोमांटिक गाना",
      kind: "song",
      mood: "romantic, acoustic",
      language: "hi",
      audience: "",
      artist: "Aarav",
    },
  },
];

const KIND_OPTIONS = [
  { value: "song", label: "Song" },
  { value: "short_film", label: "Short film" },
] as const;

const LANGUAGE_OPTIONS = [
  { value: "en", label: "English" },
  { value: "hi", label: "हिन्दी" },
  { value: "hinglish", label: "Hinglish" },
] as const;

type FieldErrors = Partial<Record<keyof FormState, string>>;

class ApiError extends Error {}

function fallbackMessage(status: number) {
  if (status === 429) return "Too many requests — please wait a minute and try again.";
  if (status === 504 || status === 408) return "The request timed out. Please try again.";
  if (status >= 500) return "The server had a problem. Please try again.";
  return "Something went wrong. Please try again.";
}

async function requestPackage(body: GenerateInput, signal: AbortSignal): Promise<GenerateOutput> {
  let res: Response;
  try {
    res = await fetch("/api/generate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    throw new ApiError("Couldn't reach the server. Check your connection and try again.");
  }
  // The platform can return non-JSON error pages (e.g. a gateway timeout), so parse defensively.
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const d = data as { error?: unknown; details?: unknown } | null;
    const msg = typeof d?.error === "string" ? d.error : fallbackMessage(res.status);
    const details = Array.isArray(d?.details) ? ` ${d.details.join(" · ")}` : "";
    throw new ApiError(msg + details);
  }
  const parsed = GenerateOutputSchema.safeParse(data);
  if (!parsed.success) throw new ApiError("The server sent an unexpected response. Please try again.");
  return parsed.data;
}

export default function Generator() {
  return (
    <ToastProvider>
      <GeneratorInner />
    </ToastProvider>
  );
}

function GeneratorInner() {
  const [form, setForm] = useState<FormState>(EMPTY);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [result, setResult] = useState<GenerateOutput | null>(null);
  // Inputs that produced `result`; section regenerations reuse these so the package stays consistent.
  const [resultInput, setResultInput] = useState<FormState | null>(null);
  const [selectedTitle, setSelectedTitle] = useState(0);
  const [busy, setBusy] = useState<Section | null>(null);
  const [error, setError] = useState<{ section: Section; message: string } | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const abortRef = useRef<AbortController | null>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  // Elapsed-seconds counter while a request is in flight (LLM calls can take 10-30s).
  useEffect(() => {
    if (!busy) return;
    const start = Date.now();
    const id = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => {
      clearInterval(id);
      setElapsed(0);
    };
  }, [busy]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setFieldErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  };

  async function run(section: Section, input: FormState, previous?: GenerateOutput) {
    const body: GenerateInput = { ...input, section, ...(previous && { previous }) };
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(section);
    setError(null);
    try {
      const out = await requestPackage(body, controller.signal);
      setResult(out);
      setResultInput(input);
      if (section === "all" || section === "titles") setSelectedTitle(0);
      return true;
    } catch (err) {
      if ((err as Error).name === "AbortError") return false;
      setError({ section, message: err instanceof ApiError ? err.message : "Something went wrong. Please try again." });
      return false;
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setBusy(null);
      }
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const parsed = GenerateInputSchema.safeParse({ ...form, section: "all" });
    if (!parsed.success) {
      const errs: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof FormState;
        errs[key] ??= issue.message;
      }
      setFieldErrors(errs);
      document.getElementById(`f-${Object.keys(errs)[0]}`)?.focus();
      return;
    }
    // Scroll results into view on small screens where they sit below the form.
    if (window.matchMedia("(max-width: 1023px)").matches) {
      requestAnimationFrame(() => resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }
    await run("all", form);
  }

  function regenerate(section: Exclude<Section, "all">) {
    if (!result || !resultInput || busy) return;
    void run(section, resultInput, result);
  }

  const sectionError = (s: Section) => (error?.section === s ? error.message : undefined);
  const loadingAll = busy === "all";

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)] lg:gap-10">
      {/* ---------- Form ---------- */}
      <div className="lg:sticky lg:top-6 lg:self-start">
        <div className="mb-4">
          <p className="mb-2 text-xs text-muted">Try an example</p>
          <div className="flex flex-wrap gap-2">
            {EXAMPLES.map((ex) => (
              <button
                key={ex.label}
                type="button"
                disabled={busy !== null}
                onClick={() => {
                  setForm(ex.form);
                  setFieldErrors({});
                }}
                className="rounded-full border border-border bg-surface px-3 py-1 text-xs text-fg/85 transition enabled:hover:border-accent/60 enabled:hover:text-fg disabled:opacity-50"
              >
                {ex.label}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={onSubmit} noValidate className="space-y-4 rounded-2xl border border-border bg-surface/60 p-4 sm:p-5">
          <Field
            id="f-topic"
            label="What's the release about?"
            hint={`${form.topic.trim().length}/${LIMITS.topic.max}`}
            error={fieldErrors.topic}
          >
            <textarea
              id="f-topic"
              rows={3}
              value={form.topic}
              maxLength={LIMITS.topic.max}
              required
              aria-invalid={!!fieldErrors.topic}
              aria-describedby={fieldErrors.topic ? "f-topic-error" : undefined}
              onChange={(e) => set("topic", e.target.value)}
              placeholder="A synthwave song about a city that only exists at night…"
              className={`${inputClass} resize-y`}
              disabled={busy !== null}
            />
          </Field>

          <div className="space-y-4">
            <Segmented name="kind" legend="Kind" options={KIND_OPTIONS} value={form.kind} onChange={(v) => set("kind", v)} disabled={busy !== null} />
            <Segmented name="language" legend="Language" options={LANGUAGE_OPTIONS} value={form.language} onChange={(v) => set("language", v)} disabled={busy !== null} />
          </div>

          <TextField id="f-mood" label="Mood / genre" max={LIMITS.mood} value={form.mood} error={fieldErrors.mood} onChange={(v) => set("mood", v)} placeholder="dreamy synthwave" disabled={busy !== null} />
          <TextField id="f-artist" label={form.kind === "song" ? "Artist" : "Creator / studio"} max={LIMITS.artist} value={form.artist} error={fieldErrors.artist} onChange={(v) => set("artist", v)} placeholder="Used in titles and credits" disabled={busy !== null} />
          <TextField id="f-audience" label="Audience" max={LIMITS.audience} value={form.audience} error={fieldErrors.audience} onChange={(v) => set("audience", v)} placeholder="indie film fans, 18–30" disabled={busy !== null} />

          <button
            type="submit"
            disabled={busy !== null}
            className="w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-fg shadow-[0_0_40px_-10px_var(--accent)] transition enabled:hover:brightness-110 disabled:cursor-wait disabled:opacity-70"
          >
            {loadingAll ? `Generating… ${elapsed}s` : result ? "Generate again" : "Generate release kit"}
          </button>
          {loadingAll && <p className="text-center text-xs text-muted">Usually 10–30 seconds.</p>}
          {error?.section === "all" && (
            <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
              {error.message}
            </p>
          )}
        </form>
      </div>

      {/* ---------- Results ---------- */}
      <p className="sr-only" role="status">
        {busy ? "Generating, please wait." : result ? "Release kit ready." : ""}
      </p>
      <div ref={resultsRef} className="min-w-0 scroll-mt-6">
        {loadingAll ? (
          <ResultsSkeleton />
        ) : result ? (
          <div className="space-y-4">
            <TitlesCard
              titles={result.titles}
              selected={selectedTitle}
              onSelect={setSelectedTitle}
              error={sectionError("titles")}
              onRegenerate={regenerate}
              busySection={busy}
            />
            <DescriptionCard
              description={result.description}
              hashtags={result.hashtags}
              error={sectionError("description")}
              onRegenerate={regenerate}
              busySection={busy}
            />
            <HashtagsCard hashtags={result.hashtags} error={sectionError("hashtags")} onRegenerate={regenerate} busySection={busy} />
            <TagsCard tags={result.tags} busy={busy === "description"} />
            <ReleasePanel result={result} title={result.titles[selectedTitle]?.text ?? result.titles[0].text} />
          </div>
        ) : (
          <EmptyState />
        )}
      </div>
    </div>
  );
}

function TextField({
  id,
  label,
  max,
  value,
  error,
  onChange,
  placeholder,
  disabled,
}: {
  id: string;
  label: string;
  max: number;
  value: string;
  error?: string;
  onChange: (v: string) => void;
  placeholder?: string;
  disabled?: boolean;
}) {
  return (
    <Field id={id} label={label} hint="optional" error={error}>
      <input
        id={id}
        type="text"
        value={value}
        maxLength={max}
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={inputClass}
        disabled={disabled}
      />
    </Field>
  );
}

function EmptyState() {
  return (
    <div className="flex min-h-[320px] flex-col items-center justify-center rounded-2xl border border-dashed border-border p-8 text-center">
      <p className="font-display text-3xl text-fg/80">Your release kit appears here.</p>
      <p className="mt-2 max-w-sm text-sm text-muted">
        6–8 titles with different angles, a description written for the “…more” fold, hashtags and SEO tags.
      </p>
    </div>
  );
}
