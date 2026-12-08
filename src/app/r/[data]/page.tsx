import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { clip, decodeRelease, type Release } from "@/lib/share";
import { embedUrl, thumbnailUrl, watchUrl } from "@/lib/youtube";

/*
 * Release page. All data comes from the URL (see lib/share.ts), so there's
 * nothing to fetch: decode, validate, render. User content is rendered as
 * text only (no dangerouslySetInnerHTML), and every URL was checked to be
 * http(s) during validation.
 */

export async function generateMetadata({ params }: PageProps<"/r/[data]">): Promise<Metadata> {
  const release = decodeRelease((await params).data);
  if (!release) {
    return { title: "Invalid release link — ReleaseKit", robots: { index: false } };
  }
  const description = clip((release.d ?? release.c ?? "Watch the release.").replace(/\s+/g, " ").trim(), 160);
  const image = { url: thumbnailUrl(release.y), width: 480, height: 360, alt: release.t };
  return {
    title: release.t,
    description,
    // User-generated pages: keep them out of search indexes.
    robots: { index: false, follow: false },
    openGraph: { type: "video.other", title: release.t, description, images: [image], videos: [{ url: watchUrl(release.y) }] },
    twitter: { card: "summary_large_image", title: release.t, description, images: [image.url] },
  };
}

export default function ReleasePage({ params }: PageProps<"/r/[data]">) {
  return (
    <Suspense fallback={<ReleaseSkeleton />}>
      <ReleaseView params={params} />
    </Suspense>
  );
}

async function ReleaseView({ params }: { params: PageProps<"/r/[data]">["params"] }) {
  const release = decodeRelease((await params).data);
  return release ? <ReleaseContent release={release} /> : <InvalidRelease />;
}

function Backdrop({ cover }: { cover?: string }) {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      {cover ? (
        // eslint-disable-next-line @next/next/no-img-element -- arbitrary user host; next/image would need an allowlist
        <img src={cover} alt="" referrerPolicy="no-referrer" className="size-full scale-125 object-cover opacity-45 blur-3xl" />
      ) : (
        <div className="size-full bg-[radial-gradient(ellipse_70%_60%_at_20%_0%,rgb(157_140_255/0.28),transparent_70%),radial-gradient(ellipse_60%_50%_at_90%_30%,rgb(236_72_153/0.14),transparent_70%)]" />
      )}
      <div className="absolute inset-0 bg-gradient-to-b from-bg/40 via-bg/75 to-bg" />
    </div>
  );
}

function ReleaseContent({ release }: { release: Release }) {
  return (
    <main className="relative isolate flex-1">
      <Backdrop cover={release.i} />
      <div className="mx-auto w-full max-w-3xl px-4 pt-10 pb-16 sm:px-6 sm:pt-16">
        <p className="text-xs uppercase tracking-[0.3em] text-muted">New release</p>
        <h1 className="mt-3 break-words font-display text-4xl leading-[1.05] sm:text-6xl">{release.t}</h1>

        {release.h && release.h.length > 0 && (
          <p className="mt-4 flex flex-wrap gap-x-3 gap-y-1 text-sm text-accent">
            {release.h.map((h) => (
              <span key={h} className="break-all">
                {h}
              </span>
            ))}
          </p>
        )}

        <div className="mt-8 overflow-hidden rounded-2xl border border-border bg-black shadow-[0_30px_120px_-30px_rgb(157_140_255/0.45)]">
          <div className="relative aspect-video">
            <iframe
              src={embedUrl(release.y)}
              title={release.t}
              className="absolute inset-0 size-full"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
              loading="lazy"
            />
          </div>
        </div>

        {release.l && release.l.length > 0 && (
          <nav aria-label="Listen and follow" className="mt-6 grid gap-2 sm:grid-cols-2">
            {release.l.map((link, i) => (
              <a
                key={`${i}-${link.u}`}
                href={link.u}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-center justify-between gap-3 rounded-xl border border-border bg-surface/80 px-4 py-3 text-sm backdrop-blur transition hover:border-accent/60"
              >
                <span className="truncate font-medium">{link.n}</span>
                <span aria-hidden className="text-muted transition group-hover:translate-x-0.5 group-hover:text-accent">
                  ↗
                </span>
              </a>
            ))}
          </nav>
        )}

        {release.d && (
          <section className="mt-10">
            <h2 className="mb-3 text-[11px] uppercase tracking-widest text-muted">About</h2>
            <p className="whitespace-pre-wrap break-words leading-relaxed text-fg/90">{release.d}</p>
          </section>
        )}

        {release.c && (
          <section className="mt-8">
            <h2 className="mb-3 text-[11px] uppercase tracking-widest text-muted">Credits</h2>
            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-fg/80">{release.c}</p>
          </section>
        )}

        <footer className="mt-14 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-6 text-xs text-muted">
          <a href={watchUrl(release.y)} target="_blank" rel="noopener noreferrer" className="hover:text-fg">
            Watch on YouTube ↗
          </a>
          <Link href="/" className="hover:text-fg">
            Made with <span className="text-accent">ReleaseKit</span>
          </Link>
        </footer>
      </div>
    </main>
  );
}

function InvalidRelease() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-24 text-center">
      <div className="max-w-md">
        <p className="text-xs uppercase tracking-[0.3em] text-muted">ReleaseKit</p>
        <h1 className="mt-3 font-display text-4xl sm:text-5xl">This release link is invalid</h1>
        <p className="mt-4 text-sm text-muted">
          It may have been cut off when it was copied, or edited by hand. Ask whoever shared it for the full link.
        </p>
        <Link
          href="/"
          className="mt-8 inline-block rounded-xl bg-accent px-5 py-2.5 text-sm font-medium text-accent-fg transition hover:brightness-110"
        >
          Make your own release page
        </Link>
      </div>
    </main>
  );
}

function ReleaseSkeleton() {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 pt-16 sm:px-6" aria-busy>
      <div className="h-3 w-24 animate-pulse rounded bg-surface-2" />
      <div className="mt-4 h-12 w-3/4 animate-pulse rounded-lg bg-surface-2" />
      <div className="mt-8 aspect-video animate-pulse rounded-2xl bg-surface-2" />
    </main>
  );
}
