import { createSerwistRoute } from "@serwist/turbopack";

// Serwist has no Turbopack bundler plugin (Turbopack supports no webpack
// plugins at all), so the worker is built by a Route Handler instead: this
// exports a prerendered /sw.js and /sw.js.map. The dynamic segment resolves
// only to the params generateStaticParams returns, so it does not shadow any
// real route.
export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } =
  createSerwistRoute({
    swSrc: "lib/sw.ts",

    // Default is esbuild-wasm; the native binary is already a dependency here
    // and is considerably faster.
    useNativeEsbuild: true,

    globIgnores: [
      // 195 of the 221 default precache entries were pdf.js runtime assets,
      // 169 of them CJK character maps. PDFs are deliberately not available
      // offline, so precaching these would have every install download several
      // megabytes it can never use. pdf.js still fetches them normally online.
      "public/pdfjs/**",
    ],

    // The offline fallback is a rendered route rather than a file on disk, so
    // globbing will never find it. The revision is what makes a new deploy
    // replace the copy already in the cache; on Vercel that is the commit,
    // and locally it is a constant, which is correct — a local build has no
    // deploy to differ from.
    additionalPrecacheEntries: [
      {
        url: "/offline",
        revision: process.env.VERCEL_GIT_COMMIT_SHA ?? "development",
      },
    ],
  });
