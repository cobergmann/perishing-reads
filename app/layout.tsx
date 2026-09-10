import type { Metadata, Viewport } from "next";
import { Inter, Source_Serif_4 } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { Nav } from "./components/nav";
import { NavIdentity, MobileNavGate } from "./components/nav-identity";
import { SyncStatus } from "./components/sync-status";
import { ServiceWorker } from "./components/service-worker";
import { SCROLL_ROOT_ID } from "@/lib/scroll-root";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const sourceSerif = Source_Serif_4({
  variable: "--font-source-serif",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Perishing Reads",
  description: "A quiet, central place for everything you've read and highlighted.",
};

// resizes-content makes iOS Safari shrink the layout viewport itself when
// the on-screen keyboard opens (Safari 16.4+), instead of only the visual
// viewport — so the 100dvh shell (and with it the bottom tab bar; a note
// drawer previously) sits correctly above the keyboard without any JS
// repositioning. A JS approach was tried and reverted for that earlier
// drawer: forcing a focused element's position on every visualViewport
// resize/scroll desynced iOS's native caret/predictive-text overlay from
// the textarea's actual screen position (confirmed on-device — typed text
// landed in the wrong place, cursor rendered detached from the input).
// Letting the browser own the resize avoids fighting its own caret
// tracking.
//
// viewportFit: "cover" is what makes env(safe-area-inset-*) resolve to real
// values instead of 0 — without it the tab bar's and header's safe-area
// padding on notched/home-indicator devices is silently a no-op, and on a
// phone that means the header sitting behind the status bar.
// themeColor tints the OS chrome around an installed app — the iOS status bar,
// the Android task-switcher header. The manifest can only carry one value, and
// this app has two grounds, so a single colour would paint cream chrome above a
// dark reader. These two follow the palette in globals.css instead.
export const viewport: Viewport = {
  interactiveWidget: "resizes-content",
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf9f5" },
    { media: "(prefers-color-scheme: dark)", color: "#171613" },
  ],
};

// Nothing here awaits anything, and nothing below it does either: the header
// no longer resolves who is signed in during the render, so there is no
// per-user data anywhere in this tree to suspend on. That is what makes every
// page's HTML identical for every account, which is what allows a service
// worker to cache one (see lib/sw.ts) — and it also means <html> and <head>
// go out in the first chunk with nothing held back behind them.
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${sourceSerif.variable} antialiased`}
    >
      {/* The viewport-height column described in lib/scroll-root.ts: the
          header and the tab bar are fixed chrome by virtue of never moving,
          and <main> is the only thing that scrolls. */}
      <body className="flex h-full flex-col overflow-hidden">
        <Nav>
          <NavIdentity />
        </Nav>
        {/* Under the header and above the scroller, so it is part of the
            fixed chrome rather than something the article scrolls past. */}
        <SyncStatus />
        {/* Under the header and above the scroller, so it is part of the
            fixed chrome rather than something the article scrolls past. */}
        <main
          id={SCROLL_ROOT_ID}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
        >
          <div className="mx-auto w-full max-w-3xl px-6 pt-10 pb-[calc(env(safe-area-inset-bottom)+2.5rem)]">
            {children}
          </div>
        </main>
        <MobileNavGate />
        <ServiceWorker />
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
