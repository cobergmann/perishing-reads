// Which paths render for whom, in one place, because two parts of the app
// have to agree about it: proxy.ts, which enforces it on the request, and the
// chrome, which draws navigation on the strength of it.

/**
 * The paths that render for somebody who is not signed in.
 *
 * proxy.ts sends every other path to /signup before it renders. That is what
 * lets the rest of the app treat a session as a fact about the request rather
 * than a question to put to the browser.
 */
export function isPublicRoute(pathname: string): boolean {
  return (
    pathname.startsWith("/login") ||
    pathname.startsWith("/signup") ||
    pathname.startsWith("/auth")
  );
}

/**
 * Whether the bottom tab bar belongs on this path.
 *
 * A question about the route, deliberately, and not about the reader. The bar
 * used to wait on the browser to say who was signed in, which meant a single
 * lookup that came back empty — a session cookie rotated mid-request, a
 * restored page resolving it before the session existed — removed every tab
 * for the life of that page, with no retry to put them back. On mobile the
 * bar is the only navigation there is, so the app became unusable with no way
 * to notice, while the server went on happily serving that reader their
 * library.
 *
 * Anything answered here is answered by the request that already rendered the
 * page, so it cannot come back empty. It also keeps every page's HTML the same
 * for every account, which is what a URL-keyed service-worker cache needs
 * (see lib/sw.ts) — a path is not somebody's name.
 */
export function hasBottomNav(pathname: string): boolean {
  if (isPublicRoute(pathname)) return false;
  // Precached at build time and served to anybody — it is excluded from the
  // proxy's matcher, so it is the one path inside the app that proves nothing
  // about a session.
  if (pathname.startsWith("/offline")) return false;
  // A session, but no profile yet. The proxy bounces every other path back
  // here until there is one, so tabs would be three ways of arriving where
  // you already are.
  if (pathname.startsWith("/onboarding")) return false;
  return true;
}

/**
 * Whether the bar is showing, as opposed to tucked below the bottom edge.
 *
 * Reading is the one screen that gives up its navigation on purpose. The page
 * is a column of text on a phone with little vertical room to spare, and the
 * header already carries the way out of it (see nav-user.tsx) — one link back
 * to the library, rather than three tabs and a raised button competing with
 * the article for the bottom of the screen.
 *
 * Separate from hasBottomNav because the difference between the two is an
 * animation: on a path where the bar belongs at all it stays mounted and
 * slides out of the way, rather than being taken out of the page mid-stride.
 */
export function bottomNavOpen(pathname: string): boolean {
  return hasBottomNav(pathname) && !pathname.startsWith("/items/");
}

/**
 * The other half of the sign-in flow, for the button in the header.
 *
 * Both public pages carry the same chrome, and on both of them the one thing
 * the header can usefully offer is the page the reader is *not* on: somebody
 * looking at the sign-up form who already has an account wants sign-in, and
 * the other way round. Offering "Sign in" on the sign-in page is a button
 * that does nothing.
 *
 * Anywhere else in the public flow — the OAuth callback, which is a redirect
 * a reader never really looks at — sign-in is the sensible default.
 */
export function authCounterpart(pathname: string): { href: string; label: string } {
  return pathname.startsWith("/login")
    ? { href: "/signup", label: "Sign up" }
    : { href: "/login", label: "Sign in" };
}
