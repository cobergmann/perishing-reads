import { type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  return await updateSession(request);
}

export const config = {
  matcher: [
    // The PWA's own files are excluded rather than treated as public routes:
    // they carry no user data and must resolve identically signed in or out.
    //
    // sw.js in particular has to. It is served from a Route Handler, so
    // without this the session check answers a signed-out (or expired)
    // request with a 307 to /signup — and an HTML page is not a registrable
    // worker script. The redirect also drops the Service-Worker-Allowed
    // header the handler sets.
    //
    // /offline is here for a subtler reason: the worker precaches it by
    // fetching it at install time, and that fetch carries whatever session
    // the browser has. Left to the proxy it would cache a redirect, and the
    // offline fallback would be a sign-up page nobody can complete offline.
    //
    // The icons need no entry of their own — the image-extension rule at the
    // end already excludes every .png and .svg, app icons included.
    "/((?!_next/static|_next/image|favicon.ico|sw\\.js|sw\\.js\\.map|offline|manifest\\.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
