// Assembling a PDF page's text, and knowing where every piece of it landed.
//
// These are the same operation and must stay that way. The stored text is
// what highlight offsets index into; the rendered text layer is what the user
// actually selects. If one side joined lines differently from the other —
// even by a single space — every highlight would be painted somewhere other
// than where it was made. So both sides call assemblePage: extraction takes
// its `text`, the reader takes its `ranges`.

export type TextPiece = {
  text: string;
  // True when this piece ends a typeset line. pdf.js reports it as
  // TextItem.hasEOL during extraction, and the reader records it on the span
  // as data-eol (see markLineEnds in pdf-reader.tsx).
  endsLine: boolean;
};

// Where a piece ended up in the assembled text. `start === end` for pieces
// that contributed nothing — whitespace that got trimmed, or a hyphen that
// was dropped when its word was rejoined.
export type PieceRange = { start: number; end: number };

export type AssembledPage = {
  text: string;
  ranges: PieceRange[];
};

type LinePiece = { index: number; start: number; end: number };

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
export function assemblePage(pieces: TextPiece[]): AssembledPage {
  const ranges: PieceRange[] = pieces.map(() => ({ start: 0, end: 0 }));

  // Group pieces into typeset lines, remembering each piece's span within
  // its line so trimming can be applied to both at once.
  const lines: { text: string; pieces: LinePiece[] }[] = [];
  let lineText = "";
  let linePieces: LinePiece[] = [];

  pieces.forEach((piece, index) => {
    const start = lineText.length;
    lineText += piece.text;
    linePieces.push({ index, start, end: lineText.length });
    if (piece.endsLine) {
      lines.push({ text: lineText, pieces: linePieces });
      lineText = "";
      linePieces = [];
    }
  });
  if (linePieces.length > 0) lines.push({ text: lineText, pieces: linePieces });

  let out = "";
  let lastPieceIndex: number | null = null;

  for (const line of lines) {
    const leading = line.text.length - line.text.trimStart().length;
    const trimmed = line.text.trim();
    if (!trimmed) continue;

    if (out.length === 0) {
      // First line of the page — nothing to join to.
    } else if (/\p{L}-$/u.test(out)) {
      // Soft hyphen from justification: drop it and close the word up. The
      // character came from whichever piece ended the previous line, so that
      // piece's range has to lose it too.
      out = out.slice(0, -1);
      if (lastPieceIndex !== null) {
        const previous = ranges[lastPieceIndex];
        previous.end = Math.max(previous.start, previous.end - 1);
      }
    } else {
      out += " ";
    }

    const base = out.length;
    out += trimmed;

    for (const linePiece of line.pieces) {
      // Shift into the trimmed line's coordinates, then clamp — a piece made
      // entirely of leading or trailing whitespace collapses to nothing.
      const start = clamp(linePiece.start - leading, 0, trimmed.length);
      const end = clamp(linePiece.end - leading, 0, trimmed.length);
      ranges[linePiece.index] = { start: base + start, end: base + end };
      lastPieceIndex = linePiece.index;
    }
  }

  return { text: out, ranges };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

// Pages are the only structural boundary a text layer actually records —
// where paragraphs begin isn't in there, and recovering it from glyph
// geometry is guesswork — so this is the one break kept in the stored text.
export const PAGE_SEPARATOR = "\n\n";

export function pageStartOffsets(pageTexts: string[]): number[] {
  const starts: number[] = [];
  let cursor = 0;
  for (const pageText of pageTexts) {
    starts.push(cursor);
    cursor += pageText.length + PAGE_SEPARATOR.length;
  }
  return starts;
}

export function joinPages(pageTexts: string[]): string {
  return pageTexts.join(PAGE_SEPARATOR);
}
