// pdf.js needs several things at runtime that can't be bundled: its Web
// Worker, and a handful of data directories it fetches on demand.
//
//   worker         — all parsing/rendering happens off the main thread
//   standard_fonts — the base-14 fonts (Helvetica, Times, …) when a PDF
//                    doesn't embed them, which academic PDFs frequently
//                    don't. Without these, rendering such a page hangs.
//   cmaps          — character maps for CJK text
//   wasm           — decoders pdf.js calls into for some image formats
//   iccs           — ICC colour profiles
//
// Copying them from node_modules on every install keeps them in lockstep
// with the installed pdfjs-dist: a worker or data file from a different
// version than the main library fails at runtime.
import { cp, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const pkgRoot = dirname(require.resolve("pdfjs-dist/package.json"));
const target = join(process.cwd(), "public", "pdfjs");

await mkdir(target, { recursive: true });

await cp(
  join(pkgRoot, "build", "pdf.worker.min.mjs"),
  join(target, "pdf.worker.min.mjs"),
);

for (const dir of ["standard_fonts", "cmaps", "wasm", "iccs"]) {
  await cp(join(pkgRoot, dir), join(target, dir), { recursive: true });
}

console.log("Copied pdf.js runtime assets to public/pdfjs/");
