// Item content is plain text with paragraphs separated by "\n\n" (see
// buildContent in lib/formatting.ts), so words are just runs of
// non-whitespace. This is deliberately the same rule the SQL backfill in
// 20260825120000_add_reading_sessions uses, so items counted at write time
// and items counted by the migration agree.
export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}
