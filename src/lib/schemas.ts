import { z } from "zod";

/*
 * Zod schemas shared by the client (form limits, typing) and the server
 * (request validation, LLM output validation). One source of truth.
 */

export const LIMITS = {
  topic: { min: 3, max: 200 },
  mood: 60,
  audience: 80,
  artist: 60,
  titleSoft: 60, // YouTube truncates titles in search around here
  titleHard: 100, // YouTube's hard title limit
  description: 5000, // YouTube's hard description limit
  hashtags: 15, // YouTube ignores ALL hashtags on a video with more than 15
  tagsTotal: 500, // YouTube's combined tag-field limit
} as const;

export const KINDS = ["song", "short_film"] as const;
export const LANGUAGES = ["en", "hi", "hinglish"] as const;
export const SECTIONS = ["all", "titles", "description", "hashtags"] as const;
export const ANGLES = ["curiosity", "emotional", "keyword", "story", "bold"] as const;

export type Kind = (typeof KINDS)[number];
export type Language = (typeof LANGUAGES)[number];
export type Section = (typeof SECTIONS)[number];
export type Angle = (typeof ANGLES)[number];

/* ---------- Output (what the API returns, after server post-processing) ---------- */

export const TitleSchema = z.object({
  text: z.string().trim().min(1).max(LIMITS.titleHard),
  angle: z.enum(ANGLES),
  chars: z.number().int().nonnegative(),
});

export const DescriptionSchema = z.object({
  hook: z.string().max(LIMITS.description),
  body: z.string().max(LIMITS.description),
  credits: z.string().max(LIMITS.description),
  cta: z.string().max(LIMITS.description),
});

export const HashtagsSchema = z.object({
  primary: z.array(z.string().max(100)).max(3),
  broad: z.array(z.string().max(100)).max(LIMITS.hashtags),
  niche: z.array(z.string().max(100)).max(LIMITS.hashtags),
});

export const GenerateOutputSchema = z.object({
  titles: z.array(TitleSchema).min(1).max(8),
  description: DescriptionSchema,
  hashtags: HashtagsSchema,
  tags: z.array(z.string().max(100)).max(60),
});

export type Title = z.infer<typeof TitleSchema>;
export type Description = z.infer<typeof DescriptionSchema>;
export type Hashtags = z.infer<typeof HashtagsSchema>;
export type GenerateOutput = z.infer<typeof GenerateOutputSchema>;

/* ---------- Input ---------- */

/** Optional free-text field: trims, caps length, and turns "" into undefined. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Must be ${max} characters or fewer`)
    .optional()
    .transform((v) => (v ? v : undefined));

export const GenerateInputSchema = z
  .object({
    topic: z
      .string({ error: "Topic is required" })
      .trim()
      .min(LIMITS.topic.min, `Topic must be at least ${LIMITS.topic.min} characters`)
      .max(LIMITS.topic.max, `Topic must be ${LIMITS.topic.max} characters or fewer`),
    kind: z.enum(KINDS, { error: 'Kind must be "song" or "short_film"' }),
    mood: optionalText(LIMITS.mood),
    language: z.enum(LANGUAGES, { error: 'Language must be "en", "hi" or "hinglish"' }),
    audience: optionalText(LIMITS.audience),
    artist: optionalText(LIMITS.artist),
    section: z.enum(SECTIONS).default("all"),
    // `previous` is client-supplied, so it is validated (and size-capped) like everything else.
    previous: GenerateOutputSchema.optional(),
  })
  .refine((v) => v.section === "all" || v.previous !== undefined, {
    message: "Regenerating a single section requires `previous`",
    path: ["previous"],
  });

export type GenerateInput = z.input<typeof GenerateInputSchema>;
export type GenerateRequest = z.output<typeof GenerateInputSchema>;

/* ---------- Raw LLM output (validated before post-processing) ---------- */

export const LlmTitlesSchema = z.array(
  z.object({ text: z.string().trim().min(1), angle: z.enum(ANGLES) }),
).min(6);

export const LlmDescriptionSchema = z.object({
  hook: z.string().trim().min(1),
  body: z.string().trim().min(1),
  credits: z.string().trim(),
  cta: z.string().trim().min(1),
});

export const LlmHashtagsSchema = z.object({
  primary: z.array(z.string()).min(1),
  broad: z.array(z.string()),
  niche: z.array(z.string()),
});

export const LlmOutputSchema = z.object({
  titles: LlmTitlesSchema,
  description: LlmDescriptionSchema,
  hashtags: LlmHashtagsSchema,
  tags: z.array(z.string()),
});

export type LlmOutput = z.infer<typeof LlmOutputSchema>;

/** Readable error list from a ZodError, e.g. ["topic: Topic must be at least 3 characters"]. */
export function formatZodError(error: z.ZodError): string[] {
  return error.issues.map((i) => (i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message));
}
