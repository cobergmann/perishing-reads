// How long an item takes to read.
//
// The figure is the same for every reader: 238 words a minute, the mean for
// adults reading English non-fiction, from Brysbaert's 2019 meta-analysis of
// around 190 studies. It is a population average and no individual reads at
// exactly that pace, which is what the leading `~` in the label is there to
// admit.
//
// This replaces an earlier feature that measured each reader's own pace from
// how they scrolled. That version could only show a number once it had
// watched five substantial sittings and they agreed closely enough, so most
// readers saw nothing at all, and what it measured was scroll behaviour
// rather than reading. A shared average is a rougher answer to a question
// every item can now be asked, rather than a sharper answer to one that was
// usually declined.
//
// Nothing here touches the database or the DOM: word count is the only input,
// so the server render and the offline reader produce the same label.

/** Words a minute. See above for where the number comes from. */
export const WORDS_PER_MINUTE = 238;

export function estimateMinutes(wordCount: number): number {
  return wordCount / WORDS_PER_MINUTE;
}

export function formatDuration(minutes: number): string {
  if (minutes < 1) return "under a minute";
  const total = Math.round(minutes);
  if (total < 60) return `${total} min`;
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  return rest === 0 ? `${hours} hr` : `${hours} hr ${rest} min`;
}

/**
 * The one place display is decided. Returns null — meaning "show nothing" —
 * for an item there is nothing to estimate for: one with no countable text,
 * such as a scanned PDF, or one already finished.
 *
 * Part-read items get the time still ahead of them rather than the whole,
 * measured against the same furthest-point progress the library shows.
 */
export function readingTimeLabel({
  wordCount,
  progress,
}: {
  wordCount: number;
  progress: number;
}): string | null {
  if (wordCount <= 0) return null;
  if (progress >= 100) return null;

  const remainingWords = wordCount * (1 - Math.max(0, progress) / 100);
  const minutes = estimateMinutes(remainingWords);
  const suffix = progress > 0 ? "left" : "read";
  return `~${formatDuration(minutes)} ${suffix}`;
}
