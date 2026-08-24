// Guards the invariant PDF highlighting depends on: the text stored for an
// item and the offsets derived from the rendered text layer come out of the
// same assembly. If these drift, every highlight lands on the wrong words.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  assemblePage,
  joinPages,
  pageStartOffsets,
  type TextPiece,
} from "@/lib/pdf-text";

function pieces(...spec: [string, boolean][]): TextPiece[] {
  return spec.map(([text, endsLine]) => ({ text, endsLine }));
}

// For every piece, slicing the assembled text by that piece's range must give
// back the piece's own text. If this holds, an offset computed from a DOM span
// is the same offset the stored text uses.
//
// Checked per line rather than per piece: only a line's *edges* are trimmed,
// so a piece in the middle of a line keeps its own spacing. The meaningful
// invariant is that a line's pieces are contiguous and together reproduce
// exactly the text the line contributed.
function assertRoundTrip(input: TextPiece[]) {
  const { text, ranges } = assemblePage(input);

  let lineStart = 0;
  input.forEach((piece, i) => {
    if (!piece.endsLine && i !== input.length - 1) return;

    const sourceLine = input
      .slice(lineStart, i + 1)
      .map((p) => p.text)
      .join("")
      .trim();
    const assembled = ranges
      .slice(lineStart, i + 1)
      .map((r) => text.slice(r.start, r.end))
      .join("");
    const expected = /\p{L}-$/u.test(sourceLine) ? sourceLine.slice(0, -1) : sourceLine;
    assert.equal(assembled, expected, `line ${lineStart}-${i} does not round-trip`);

    for (let j = lineStart; j < i; j++) {
      assert.equal(ranges[j].end, ranges[j + 1].start, `gap between pieces ${j} and ${j + 1}`);
    }
    lineStart = i + 1;
  });
}

test("plain wrap joins with a space", () => {
  assert.equal(
    assemblePage(pieces(["scientists applied several", true], ["strategies to improve", false])).text,
    "scientists applied several strategies to improve",
  );
});

test("soft hyphen closes the word up", () => {
  assert.equal(
    assemblePage(pieces(["the microencap-", true], ["sulation refers to", false])).text,
    "the microencapsulation refers to",
  );
});

test("several pieces on one line concatenate directly", () => {
  assert.equal(
    assemblePage(pieces(["In 1955, ", false], ["Barrett K. Green", false], [" received", true])).text,
    "In 1955, Barrett K. Green received",
  );
});

test("blank lines are skipped", () => {
  assert.equal(
    assemblePage(pieces(["first", true], ["   ", true], ["second", false])).text,
    "first second",
  );
});

test("an empty page assembles to an empty string", () => {
  assert.deepEqual(assemblePage([]), { text: "", ranges: [] });
});

test("second line starts after the inserted space", () => {
  const { text, ranges } = assemblePage(
    pieces(["Despite some problems", true], ["it is still growing", false]),
  );
  assert.equal(text.slice(ranges[0].start, ranges[0].end), "Despite some problems");
  assert.equal(text.slice(ranges[1].start, ranges[1].end), "it is still growing");
});

test("dropped hyphen shrinks the owning piece and the next abuts it", () => {
  // The hyphen belongs to piece 0 and must vanish from its range too,
  // otherwise a highlight ending at that word would be one character short.
  const { text, ranges } = assemblePage(pieces(["microencap-", true], ["sulation", false]));
  assert.equal(text.slice(ranges[0].start, ranges[0].end), "microencap");
  assert.equal(ranges[1].start, ranges[0].end);
});

test("line padding is trimmed out of the text and out of the range", () => {
  const { text, ranges } = assemblePage(pieces(["  padded line  ", true], ["next", false]));
  assert.equal(text, "padded line next");
  assert.equal(text.slice(ranges[0].start, ranges[0].end), "padded line");
});

test("a multi-piece justified paragraph round-trips", () => {
  assertRoundTrip(
    pieces(
      ["To overcome these barriers, scientists applied several", true],
      ["strategies to improve probiotics viability, including", true],
      ["nanoparticles, polymer gels, and microencap-", true],
      ["sulation to protect sensitive probiotic cells.", false],
    ),
  );
});

test("mixed runs within lines round-trip", () => {
  assertRoundTrip(
    pieces(
      ["In 1955, the chemist ", false],
      ["Barrett K. Green", false],
      [" received a patent for the", true],
      ["process of microencapsulation ", false],
      ["[7]", false],
      ["; at first, it was for typing paper.", false],
    ),
  );
});

test("page starts are the running total of page lengths plus the separator", () => {
  const pages = ["one", "twotwo", "three"];
  const starts = pageStartOffsets(pages);
  assert.deepEqual(starts, [0, 5, 13]);

  // The offsets have to address the joined string the reader stores.
  const joined = joinPages(pages);
  pages.forEach((page, i) => {
    assert.equal(joined.slice(starts[i], starts[i] + page.length), page);
  });
});
