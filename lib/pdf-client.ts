import type {
  PDFDocumentProxy,
  TextContent,
  TextItem,
} from "pdfjs-dist/types/src/display/api";
import { assemblePage, joinPages, type TextPiece } from "./pdf-text";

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

// The pieces of text pdf.js reports for a page, in the order it reports
// them. The rendered text layer produces one span per piece, in the same
// order, which is what lets a selection be mapped back to stored offsets.
export function pageTextPieces(content: TextContent): TextPiece[] {
  const pieces: TextPiece[] = [];
  for (const item of content.items) {
    // The items array mixes TextItem with TextMarkedContent (structure
    // markers carrying no text at all).
    if (!("str" in item)) continue;
    const textItem = item as TextItem;
    pieces.push({ text: textItem.str, endsLine: textItem.hasEOL });
  }
  return pieces;
}

export async function extractPdfPageTexts(
  doc: PDFDocumentProxy,
): Promise<string[]> {
  const pages: string[] = [];
  for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
    const page = await doc.getPage(pageNum);
    try {
      const content = await page.getTextContent();
      pages.push(assemblePage(pageTextPieces(content)).text);
    } finally {
      page.cleanup();
    }
  }
  return pages;
}

// The single source of truth for a PDF item's text.
//
// Whatever this returns at upload time is what gets stored in Item.content,
// and highlight offsets index into it. The reader re-derives the same text
// from the same file to line those offsets back up with the rendered text
// layer, so the ONLY hard requirement is that it stays deterministic: same
// bytes in, same string out. Both sides go through assemblePage precisely so
// there is one implementation to stay consistent with.
export async function extractPdfText(doc: PDFDocumentProxy): Promise<string> {
  return joinPages(await extractPdfPageTexts(doc));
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
