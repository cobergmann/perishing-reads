import { Suspense } from "react";
import type { Metadata, Viewport } from "next";
import { Inter, Source_Serif_4 } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { Nav, NavUser, NavUserFallback, MobileNavGate } from "./components/nav";
import { MobileNavFallback } from "./components/mobile-nav";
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
// viewport — so plain `fixed; bottom-0` elements (the mobile tab bar today;
// a note drawer previously) sit correctly above the keyboard without any JS
// repositioning. A JS approach was tried and reverted for that earlier
// drawer: forcing a focused element's position on every visualViewport
// resize/scroll desynced iOS's native caret/predictive-text overlay from
// the textarea's actual screen position (confirmed on-device — typed text
// landed in the wrong place, cursor rendered detached from the input).
// Letting the browser own the resize avoids fighting its own caret
// tracking.
//
// viewportFit: "cover" is what makes env(safe-area-inset-bottom) resolve to
// a real value instead of 0 — without it the tab bar's safe-area padding
// on notched/home-indicator devices is silently a no-op.
export const viewport: Viewport = {
  interactiveWidget: "resizes-content",
  viewportFit: "cover",
};

// Deliberately not async. Nothing here may await: React cannot emit <html>
// and <head> until the root layout returns, so an await at this level keeps
// the stylesheet and script tags out of the first chunk and the browser
// discovers them only once the server has finished the entire render. Every
// piece of per-user data now hangs off a Suspense boundary further down.
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${sourceSerif.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <Nav>
          <Suspense fallback={<NavUserFallback />}>
            <NavUser />
          </Suspense>
        </Nav>
        <main className="mx-auto w-full max-w-3xl flex-1 px-6 pt-10 pb-[calc(env(safe-area-inset-bottom)+3.5rem+2.5rem)] sm:pb-10">
          {children}
        </main>
        <Suspense fallback={<MobileNavFallback />}>
          <MobileNavGate />
        </Suspense>
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
