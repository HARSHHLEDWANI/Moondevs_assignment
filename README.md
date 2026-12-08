# ReleaseKit

**Turn a song or short-film idea into a ready-to-paste YouTube package (titles, description, hashtags and tags), then share a release page with the video embedded.**

**Live:** https://moondevsassignment.vercel.app · Built for The Moon Devs studio-tool challenge.

![ReleaseKit generator](docs/generator.png)

## Features

- **Idea machine.** Enter a topic, the kind (song or short film), mood, language (English, हिन्दी in Devanagari, or Hinglish in Roman script), audience and artist. You get:
  - **6–8 titles**, each written from a different angle (curiosity, emotional, keyword, story, bold). Each title has a live character count that turns amber above 60 and red above 100.
  - **A description** split into hook, body, credits and CTA. The hook is shown as the "above the fold" part that viewers see before "…more", and there's a total counter out of 5,000.
  - **Hashtags.** The 3 primary ones (YouTube shows these above the title) plus broad and niche tags, capped at 15.
  - **Tags** for YouTube's SEO keyword field, capped at 500 characters.
- **Regenerate one section** (titles, description or hashtags) without losing the others. The model sees the rest of the package so the new section stays consistent with it.
- **Release page.** Pick a title, paste the YouTube link, and optionally add a cover image, credits and up to 4 links. This produces a shareable `/r/…` page with the video embedded, a blurred cover backdrop and proper link previews (Open Graph). **There's no database: the page's data lives in the URL.**
- One-click example prompts, copy buttons everywhere, loading skeletons, friendly errors, keyboard-accessible and responsive.

## Run locally

```bash
npm install
cp .env.example .env.local     # then add your key
npm run dev                    # http://localhost:3000
```

| Variable | Required | Notes |
| --- | --- | --- |
| `GROQ_API_KEY` | yes | Server-only. Never prefix it with `NEXT_PUBLIC_`. Get one free at [console.groq.com/keys](https://console.groq.com/keys). |
| `GROQ_MODEL` | no | Defaults to `openai/gpt-oss-120b`. If this model is rate-limited, overloaded, unknown or slow, the app falls back to `openai/gpt-oss-20b`. |

`npm run build` runs the TypeScript check and builds the app; `npm run lint` runs ESLint.

## Architecture

One Next.js 16 app (App Router), deployed on Vercel. There's no separate backend: the server side is a single Route Handler.

```
Browser (Generator.tsx)
  │  POST /api/generate  { topic, kind, language, …, section, previous? }
  ▼
route.ts ── same-origin JSON check → per-IP rate limit → zod-validate body (400 on failure)
  │
  ▼
llm.ts ── build prompt → Groq (strict JSON-schema structured output, plain fetch)
  │        └─ hedge.ts: retry / fallback model / hedged parallel call, first valid result wins
  │        └─ zod-validate model output → postprocess.ts (deterministic clean-up)
  ▼
validated JSON → UI.  "Make release page" → share.ts encodes → /r/<data> decodes, validates, renders
```

| File | Role |
| --- | --- |
| `src/lib/schemas.ts` | Zod schemas and limits, shared by client and server (one source of truth). |
| `src/lib/llm.ts` | Server-only (`import "server-only"`): prompts, the Groq call, output validation. |
| `src/lib/hedge.ts` | Pure retry and hedging logic, kept separate so it can be tested with fake calls. |
| `src/lib/postprocess.ts` | Pure functions for char counts, hashtag and tag normalisation, and the 5,000-char cap. The UI uses the same functions, so its numbers always match the server's. |
| `src/lib/share.ts`, `src/lib/youtube.ts` | Encoding/decoding the release payload, and the strict YouTube URL parser. |

### Why structured output + zod

The model's reply is treated as untrusted input. Groq runs in strict JSON-schema mode, which constrains generation to the schema's shape. Zod still checks it, because the schema can't express everything: strict mode doesn't document array-size limits, so "6–8 titles" and "exactly 3 primary hashtags" are enforced by zod, and lengths can still drift. After validation, the server recomputes everything that is mechanical instead of trusting the model:
- title character counts, dropping titles over 100
- hashtag normalisation: adds `#`, strips punctuation (Devanagari marks are kept), dedupes case-insensitively, caps at 15
- tag rules
- the 5,000-character description limit
- removing `<` and `>`, which YouTube rejects

If validation fails, the call is retried. The client never sees raw provider errors or stack traces; each failure type maps to a short, friendly message.

**Reliability.** I started on Gemini. During the build its flash model kept returning 503 "high demand", and the free tier (20 requests per day per model) ran out during testing, so I moved to Groq. Groq's API is OpenAI-compatible, so it's called with plain `fetch` and needs no SDK. Because the retry logic sits in a provider-agnostic `hedge.ts`, the switch only touched `llm.ts`. `hedge.ts` does three things:
- It retries invalid output or a transient error (rate limit, 503, 5xx, timeout, unknown model) on the next model in the chain. Rate limits are per model, so the next model is a real second chance.
- If the first call is still running after 8 seconds, it starts a second call in parallel (a "hedged request", the pattern from Google's *The Tail at Scale*). The first valid answer wins and the other call is aborted.
- It caps everything at 4 calls inside a 45-second budget. A hard error (invalid key, bad request) stops any new calls, but lets calls already in flight finish.

### Why the release page lives in the URL, not a database

The release page is a static view of data the user already has. Storing it would mean a database plus auth, spam handling and deletion, all of which are out of scope for a 4-hour build. Instead, the payload goes through four steps:
1. It's validated with zod.
2. It's serialised with `JSON.stringify`, using short keys.
3. It's compressed with `lz-string`'s `compressToEncodedURIComponent`.
4. The result becomes the path segment: `/r/<data>`.

The page decodes the segment and validates it again. Anything malformed shows a friendly "This release link is invalid" page. The description is capped at 1,500 characters, which keeps a typical link to about 1 KB.

Trade-offs: links can't be edited or taken down after they're shared, and anyone can craft one. That's why every field is validated again on decode and rendered as plain text, and why the page is `noindex`.

### Security choices

- **API key:** read only on the server (`process.env.GROQ_API_KEY` in a `server-only` module). I checked the production build: neither the key name nor its value appears in `.next/static`.
- **Inputs:** length-capped on the client (`maxLength`) and on the server (zod). The request body is capped at 64 KB. `previous` comes from the client, so it's validated like any other input.
- **Rate limit:** 10 requests per minute per IP, kept in memory. On serverless this applies **per instance**, which is fine for a demo; production would use Redis or Upstash.
- **Quota abuse:** the API only accepts `application/json` from its own origin. A cross-site form or `fetch` can't spend the LLM quota, because it triggers a CORS preflight that the browser then fails.
- **Release page XSS:** user text is rendered as text, never with `dangerouslySetInnerHTML`. Link and cover URLs must be `http:` or `https:`, so `javascript:` and `data:` are rejected when the link is built *and* when it's decoded. External links use `rel="noopener noreferrer"`. Video IDs must match `^[A-Za-z0-9_-]{11}$`, and the host check is exact, so `youtube.com.evil.com` fails.
- **Headers:** a CSP that only allows `youtube-nocookie.com` frames, plus `frame-ancestors 'none'`, `object-src 'none'`, `nosniff` and a strict referrer policy. The embed uses `youtube-nocookie.com`.

## YouTube constraints handled

| Constraint | How ReleaseKit handles it |
| --- | --- |
| Titles truncate in search at about 60 chars; the hard limit is 100 | The prompt asks for 60 or fewer. The counter turns amber above 60 and red above 100. The server drops titles over 100. |
| Only the first 1–2 description lines show before "…more" | A dedicated `hook` field, shown in the UI as "above the fold". |
| Descriptions are limited to 5,000 chars | The server trims the body so that the full pasted text (including hashtags) fits. The live counter shows the total. |
| More than 15 hashtags and YouTube ignores **all** of them | Capped at 15 after normalisation and dedupe. |
| The first 3 description hashtags show above the title | `primary` holds exactly 3 and is highlighted. "Copy all" on the description puts the hashtags at the end. |
| Hashtags can't contain spaces or punctuation | Normalised to letters, numbers and combining marks, so `#बारिशकीरात` works. |
| The tag field has a 500-char limit, and commas split tags | Tags are cleaned, deduped and budgeted with YouTube's own counting rule (commas, plus quotes around multi-word tags). |
| `<` and `>` aren't allowed in titles or descriptions | Stripped on the server. |

## What I'd add next

- **Channel-voice profile:** learn tone and formats from a channel's past uploads, and generate in that voice.
- **Title A/B scoring:** score titles against real click-through data from the YouTube Analytics API.
- **Auto-post on release:** post to Discord or Telegram when the video goes live.
- **AI thumbnail concepts:** generate thumbnail ideas that match the chosen title.
- **Saved release kits:** a small store for revisiting and editing past packages (and editable release pages).
