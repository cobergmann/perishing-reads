// Guards the invariant PDF highlighting depends on: the text stored for an
// item and the offsets derived from the rendered text layer come out of the
// same assembly. If these drift, every highlight lands on the wrong words.
//
//   npm run check:pdf-text
import { assemblePage, type TextPiece } from "../lib/pdf-text";

let failures = 0;

function check(name: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
  if (!ok) console.log(`        expected ${JSON.stringify(expected)}\n        actual   ${JSON.stringify(actual)}`);
}

function pieces(...spec: [string, boolean][]): TextPiece[] {
  return spec.map(([text, endsLine]) => ({ text, endsLine }));
}

// The invariant the whole feature rests on: for every piece, slicing the
// assembled text by that piece's range must give back the piece's own text.
// If this holds, an offset computed from a DOM span is the same offset the
// stored text uses.
// Checked per line rather than per piece: only a line's *edges* are trimmed,
// so a piece in the middle of a line keeps its own spacing. The meaningful
// invariant is that a line's pieces are contiguous and together reproduce
// exactly the text the line contributed.
function checkRoundTrip(name: string, input: TextPiece[]) {
  const { text, ranges } = assemblePage(input);
  const mismatches: string[] = [];

  let lineStart = 0;
  input.forEach((piece, i) => {
    if (!piece.endsLine && i !== input.length - 1) return;

    const linePieces = ranges.slice(lineStart, i + 1);
    const sourceLine = input
      .slice(lineStart, i + 1)
      .map((p) => p.text)
      .join("")
      .trim();

    const assembled = linePieces.map((r) => text.slice(r.start, r.end)).join("");
    const expected = /\p{L}-$/u.test(sourceLine) ? sourceLine.slice(0, -1) : sourceLine;
    if (assembled !== expected) {
      mismatches.push(`line ${lineStart}-${i}: ${JSON.stringify(assembled)} != ${JSON.stringify(expected)}`);
    }

    for (let j = lineStart; j < i; j++) {
      if (ranges[j].end !== ranges[j + 1].start) {
        mismatches.push(`gap between pieces ${j} and ${j + 1}`);
      }
    }
    lineStart = i + 1;
  });

  const ok = mismatches.length === 0;
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name} (round-trip)`);
  mismatches.forEach((m) => console.log(`        ${m}`));
}

// --- assembled text -------------------------------------------------------

check(
  "plain wrap joins with a space",
  assemblePage(pieces(["scientists applied several", true], ["strategies to improve", false])).text,
  "scientists applied several strategies to improve",
);

check(
  "soft hyphen closes the word up",
  assemblePage(pieces(["the microencap-", true], ["sulation refers to", false])).text,
  "the microencapsulation refers to",
);

check(
  "several pieces on one line concatenate directly",
  assemblePage(pieces(["In 1955, ", false], ["Barrett K. Green", false], [" received", true])).text,
  "In 1955, Barrett K. Green received",
);

check(
  "blank lines are skipped",
  assemblePage(pieces(["first", true], ["   ", true], ["second", false])).text,
  "first second",
);

// --- offsets --------------------------------------------------------------

{
  const input = pieces(["Despite some problems", true], ["it is still growing", false]);
  const { text, ranges } = assemblePage(input);
  check("second line starts after the inserted space", text.slice(ranges[1].start, ranges[1].end), "it is still growing");
  check("first line keeps its own range", text.slice(ranges[0].start, ranges[0].end), "Despite some problems");
}

{
  // The hyphen belongs to piece 0 and must vanish from its range too,
  // otherwise a highlight ending at that word would be one character long.
  const input = pieces(["microencap-", true], ["sulation", false]);
  const { text, ranges } = assemblePage(input);
  check("dropped hyphen shrinks the owning piece", text.slice(ranges[0].start, ranges[0].end), "microencap");
  check("following piece abuts it with no gap", ranges[1].start, ranges[0].end);
}

{
  const input = pieces(["  padded line  ", true], ["next", false]);
  const { text, ranges } = assemblePage(input);
  check("leading whitespace is trimmed away", text, "padded line next");
  check("range excludes the padding", text.slice(ranges[0].start, ranges[0].end), "padded line");
}

// --- round trips ----------------------------------------------------------

checkRoundTrip("multi-piece justified paragraph", pieces(
  ["To overcome these barriers, scientists applied several", true],
  ["strategies to improve probiotics viability, including", true],
  ["nanoparticles, polymer gels, and microencap-", true],
  ["sulation to protect sensitive probiotic cells.", false],
));

checkRoundTrip("mixed runs within lines", pieces(
  ["In 1955, the chemist ", false],
  ["Barrett K. Green", false],
  [" received a patent for the", true],
  ["process of microencapsulation ", false],
  ["[7]", false],
  ["; at first, it was for typing paper.", false],
));

console.log(failures === 0 ? "\nAll checks passed." : `\n${failures} check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
