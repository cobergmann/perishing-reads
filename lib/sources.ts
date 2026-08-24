import type { SourceType } from "@prisma/client";

// What a source is called on screen. The library list, the reader's header
// and the add form all label the same enum, and each used to carry its own
// copy — so a new SourceType had to be remembered in three places, and one of
// the three typed its map as Record<string, string> and needed a fallback for
// the case the other two made impossible.
export const SOURCE_LABELS: Record<SourceType, string> = {
  SUBSTACK: "Substack",
  X: "X (Twitter)",
  ARTICLE: "Article",
  BOOK: "Book",
  PDF: "PDF",
  OTHER: "Other",
};

export const SOURCE_VALUES = Object.keys(SOURCE_LABELS) as SourceType[];

// The add form's picker. It differs from the list above twice over: the
// reader is choosing a kind rather than reading one back, so ARTICLE names
// both of the things people arrive with — and it leads, being the answer most
// often wanted.
const PICKER_LABELS: Partial<Record<SourceType, string>> = {
  ARTICLE: "Article / blog",
};

const PICKER_ORDER: SourceType[] = [
  "ARTICLE",
  "SUBSTACK",
  "X",
  "BOOK",
  "PDF",
  "OTHER",
];

export const SOURCE_OPTIONS = PICKER_ORDER.map((value) => ({
  value,
  label: PICKER_LABELS[value] ?? SOURCE_LABELS[value],
}));
