import type { SourceType } from "@prisma/client";

// What a source is called on screen. The library list, the reader's header
// and the add form all label the same enum, and each used to carry its own
// copy — so a new SourceType had to be remembered in three places, and one of
// the three typed its map as Record<string, string> and needed a fallback for
// the case the other two made impossible.
//
// These name the *form* of a document, not where it was published. Substack
// and X were categories here once and were the wrong cut: a Substack post is
// an article, and knowing which newsletter platform served it says nothing
// about how it reads. Transcript and Essay replaced them because those are
// differences a reader acts on — a transcript is skimmed for who said what,
// an essay is read through.
export const SOURCE_LABELS: Record<SourceType, string> = {
  ARTICLE: "Article",
  ESSAY: "Essay",
  TRANSCRIPT: "Transcript",
  PDF: "PDF",
  OTHER: "Other",
};

export const SOURCE_VALUES = Object.keys(SOURCE_LABELS) as SourceType[];

// The add form's picker: the same labels, in the order worth offering them.
// Article leads, being the answer most often wanted; Other closes, being the
// answer nobody is looking for first.
const PICKER_ORDER: SourceType[] = [
  "ARTICLE",
  "ESSAY",
  "TRANSCRIPT",
  "PDF",
  "OTHER",
];

export const SOURCE_OPTIONS = PICKER_ORDER.map((value) => ({
  value,
  label: SOURCE_LABELS[value],
}));
