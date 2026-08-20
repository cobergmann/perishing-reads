import type {
  PDFDocumentProxy,
  PDFPageProxy,
  TextItem,
} from "pdfjs-dist/types/src/display/api";

// pdf.js reaches for DOMMatrix/canvas at module scope, so it can only ever be
// imported in the browser — hence the lazy dynamic import rather than a
// top-level one. (Importing it on the server is exactly what broke the old
// pdf-parse-based upload path.)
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

export type PdfText = {
  text: string;
  // Offset of each page's first character within `text`. Highlights are
  // stored as offsets into `text`, so this is what turns a stored offset
  // back into "page N, character M" when painting.
  pageStarts: number[];
};

const PAGE_SEPARATOR = "\n\n";

// The single source of truth for a PDF item's text.
//
// Whatever this returns at upload time is what gets stored in Item.content,
// and highlight offsets index into it. The reader re-runs this same function
// on the same file to line those offsets back up with the rendered text
// layer, so the ONLY hard requirement is that it stays deterministic: same
// bytes in, same string out. Any change to how pages are joined or items are
// concatenated silently shifts every highlight saved before the change.
export async function extractPdfText(doc: PDFDocumentProxy): Promise<PdfText> {
  const pageTexts: string[] = [];

  for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
    const page = await doc.getPage(pageNum);
    try {
      pageTexts.push(await extractPageText(page));
    } finally {
      page.cleanup();
    }
  }

  const pageStarts: number[] = [];
  let cursor = 0;
  for (const pageText of pageTexts) {
    pageStarts.push(cursor);
    cursor += pageText.length + PAGE_SEPARATOR.length;
  }

  return { text: pageTexts.join(PAGE_SEPARATOR), pageStarts };
}

export async function extractPageText(page: PDFPageProxy): Promise<string> {
  const content = await page.getTextContent();
  let out = "";
  for (const item of content.items) {
    // The items array mixes TextItem with TextMarkedContent (structure
    // markers carrying no text at all).
    if (!("str" in item)) continue;
    const textItem = item as TextItem;
    out += textItem.str;
    if (textItem.hasEOL) out += "\n";
  }
  return out;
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
