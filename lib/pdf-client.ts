import type {
  PDFDocumentProxy,
  PDFPageProxy,
  TextItem,
} from "pdfjs-dist/types/src/display/api";

const PDFJS_ASSETS = "/pdfjs";

// pdf.js fetches these on demand rather than bundling them. standardFontDataUrl
// is the load-bearing one: a PDF that references a base-14 font (Helvetica,
// Times…) without embedding it — which plenty of papers do — never finishes
// rendering if pdf.js can't find the substitute font data. The trailing
// slashes are required; pdf.js concatenates file names straight onto these.
const DOCUMENT_ASSET_PARAMS = {
  standardFontDataUrl: `${PDFJS_ASSETS}/standard_fonts/`,
  cMapUrl: `${PDFJS_ASSETS}/cmaps/`,
  cMapPacked: true,
  wasmUrl: `${PDFJS_ASSETS}/wasm/`,
  iccUrl: `${PDFJS_ASSETS}/iccs/`,
};

// pdf.js reaches for DOMMatrix/canvas at module scope, so it can only ever be
// imported in the browser — hence the lazy dynamic import rather than a
// top-level one. (Importing it on the server is exactly what broke the old
// pdf-parse-based upload path.)
let pdfjsPromise: Promise<typeof import("pdfjs-dist")> | null = null;

export function loadPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import("pdfjs-dist").then((pdfjs) => {
      // Copied out of node_modules at install time by scripts/copy-pdf-worker.mjs
      // so the worker on disk always matches the installed pdfjs-dist.
      pdfjs.GlobalWorkerOptions.workerSrc = `${PDFJS_ASSETS}/pdf.worker.min.mjs`;
      return pdfjs;
    });
  }
  return pdfjsPromise;
}

export async function openPdfFromData(data: ArrayBuffer): Promise<PDFDocumentProxy> {
  const pdfjs = await loadPdfJs();
  // getDocument transfers ownership of the buffer to the worker, which
  // detaches it on the caller's side — pass a copy so the caller can still
  // upload the same bytes afterwards.
  return pdfjs.getDocument({ ...DOCUMENT_ASSET_PARAMS, data: data.slice(0) })
    .promise;
}

export async function openPdfFromUrl(url: string): Promise<PDFDocumentProxy> {
  const pdfjs = await loadPdfJs();
  return pdfjs.getDocument({ ...DOCUMENT_ASSET_PARAMS, url }).promise;
}

// Turns the lines of a PDF back into prose.
//
// A PDF has no sentences, only typeset lines: text is broken wherever the
// typesetter needed to break it, mid-sentence and mid-word. Those breaks are
// presentation, not content — nobody quoting a paper wants it hard-wrapped at
// someone else's column width — so they're joined back up here.
//
// Trailing hyphens are dropped rather than kept, since an end-of-line hyphen
// in a justified document is nearly always one the typesetter inserted. The
// exception is a real compound that happens to break at the hyphen, which
// this turns into "wellknown"; that's the rarer error, and the less
// recoverable alternative is leaving "microencap- sulation" in every quote.
export function joinLines(lines: string[]): string {
  let out = "";
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (!out) {
      out = trimmed;
    } else if (/\p{L}-$/u.test(out)) {
      out = `${out.slice(0, -1)}${trimmed}`;
    } else {
      out += ` ${trimmed}`;
    }
  }
  return out;
}

const PAGE_SEPARATOR = "\n\n";

// The single source of truth for a PDF item's text.
//
// Whatever this returns at upload time is what gets stored in Item.content,
// and highlight offsets index into it. The reader re-runs this same function
// on the same file to line those offsets back up with the rendered text
// layer, so the ONLY hard requirement is that it stays deterministic: same
// bytes in, same string out. Any change to how lines are joined silently
// shifts every highlight saved before the change.
//
// Note this keeps no paragraph structure within a page — a text layer
// doesn't record where paragraphs start, and recovering that from glyph
// geometry is guesswork. Pages are the only boundary that's actually known.
export async function extractPdfText(doc: PDFDocumentProxy): Promise<string> {
  const pages: string[] = [];
  for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
    const page = await doc.getPage(pageNum);
    try {
      pages.push(joinLines(await extractPageLines(page)));
    } finally {
      page.cleanup();
    }
  }
  return pages.join(PAGE_SEPARATOR);
}

async function extractPageLines(page: PDFPageProxy): Promise<string[]> {
  const content = await page.getTextContent();
  const lines: string[] = [];
  let current = "";

  for (const item of content.items) {
    // The items array mixes TextItem with TextMarkedContent (structure
    // markers carrying no text at all).
    if (!("str" in item)) continue;
    const textItem = item as TextItem;
    current += textItem.str;
    if (textItem.hasEOL) {
      lines.push(current);
      current = "";
    }
  }
  if (current) lines.push(current);

  return lines;
}

export type PdfMetadata = { title: string | null; author: string | null };

export async function extractPdfMetadata(
  doc: PDFDocumentProxy,
): Promise<PdfMetadata> {
  try {
    const { info } = (await doc.getMetadata()) as {
      info?: { Title?: string; Author?: string };
    };
    return {
      title: info?.Title?.trim() || null,
      author: info?.Author?.trim() || null,
    };
  } catch {
    // Metadata is a nicety — a PDF with a broken info dictionary should
    // still be readable.
    return { title: null, author: null };
  }
}
