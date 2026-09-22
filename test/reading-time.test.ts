import { test } from "node:test";
import assert from "node:assert/strict";
import {
  formatDuration,
  readingTimeLabel,
  WORDS_PER_MINUTE,
} from "@/lib/reading-time";
import { countWords } from "@/lib/word-count";

// --- what the reader is shown --------------------------------------------

test("the estimate is one pace for everyone, applied to the word count", () => {
  // An hour's worth of words at the shared average comes back as an hour, so
  // the label is reading WORDS_PER_MINUTE rather than a number of its own.
  const label = readingTimeLabel({ wordCount: WORDS_PER_MINUTE * 60, progress: 0 });
  assert.equal(label, "~1 hr read");
});

test("an estimate is shown only for what is left to read", () => {
  const label = (wordCount: number, progress: number) =>
    readingTimeLabel({ wordCount, progress });

  assert.equal(label(2380, 0), "~10 min read");
  assert.equal(label(2380, 50), "~5 min left");
  // Finished, and text-free items have nothing to estimate.
  assert.equal(label(2380, 100), null);
  assert.equal(label(0, 0), null);
});

test("every item with text gets a number, whatever the reader has read", () => {
  // The point of the change: the old estimate was hidden until an account's
  // own history could support it, which for most accounts was never.
  for (const wordCount of [500, 3000, 100_000]) {
    for (const progress of [0, 50, 99]) {
      assert.ok(readingTimeLabel({ wordCount, progress }));
    }
  }
});

test("durations read as a person would say them", () => {
  assert.equal(formatDuration(0.4), "under a minute");
  assert.equal(formatDuration(12), "12 min");
  assert.equal(formatDuration(60), "1 hr");
  assert.equal(formatDuration(95), "1 hr 35 min");
});

test("a very short item rounds to words, not to nothing", () => {
  // Under a minute is still an answer, and a truthful one — unlike the
  // silence it would have got while the estimate was per-reader.
  assert.equal(readingTimeLabel({ wordCount: 40, progress: 0 }), "~under a minute read");
});

// --- word counting -------------------------------------------------------

test("words are runs of non-whitespace, matching the SQL backfill", () => {
  assert.equal(countWords("one two three"), 3);
  assert.equal(countWords("First para here.\n\nSecond para follows."), 6);
  assert.equal(countWords("one two\n"), 2);
  assert.equal(countWords("  leading   and  trailing   "), 3);
  assert.equal(countWords("a\tb\nc  d"), 4);
  // Both must be 0, or a scanned PDF would claim an estimate it cannot back.
  assert.equal(countWords(""), 0);
  assert.equal(countWords("   \n\n  "), 0);
});
