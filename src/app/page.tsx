import Generator from "@/components/Generator";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-10 pb-16 sm:px-6 sm:pt-14">
      <header className="mb-8 sm:mb-10">
        <p className="text-xs uppercase tracking-[0.3em] text-muted">ReleaseKit</p>
        <h1 className="mt-3 font-display text-4xl leading-[1.05] sm:text-6xl">
          Package your release <span className="italic text-accent">for YouTube.</span>
        </h1>
        <p className="mt-4 max-w-xl text-sm text-muted sm:text-base">
          Titles, a description written for the “…more” fold, hashtags and tags for your song or short film — then a
          shareable release page.
        </p>
      </header>
      <Generator />
    </main>
  );
}
