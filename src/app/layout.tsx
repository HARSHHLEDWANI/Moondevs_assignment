import type { Metadata } from "next";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const instrumentSerif = Instrument_Serif({
  variable: "--font-instrument-serif",
  subsets: ["latin"],
  weight: "400",
});

export const metadata: Metadata = {
  title: "ReleaseKit — by Harsh Ledwani",
  description:
    "Generate YouTube titles, descriptions and hashtags for songs and short films, then share a release page.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${instrumentSerif.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col font-sans">
        {children}
        <footer className="border-t border-border/60 px-4 py-6 text-center text-xs text-muted">
          Built by Harsh Ledwani ·{" "}
          <a href="https://github.com/HARSHHLEDWANI" target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:text-fg hover:underline">
            GitHub
          </a>{" "}
          ·{" "}
          <a href="https://harsh-ledwani.vercel.app" target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:text-fg hover:underline">
            Portfolio
          </a>
        </footer>
      </body>
    </html>
  );
}
