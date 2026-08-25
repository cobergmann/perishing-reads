import { test } from "node:test";
import assert from "node:assert/strict";
import {
  estimateReadingSpeed,
  describeConfidenceGap,
  formatDuration,
  readingTimeLabel,
  MIN_SESSIONS,
  type ReadingSample,
} from "@/lib/reading-speed";
import { ReadingSampler, TICK_MS, IDLE_TIMEOUT_MS } from "@/lib/reading-sampler";
import { countWords } from "@/lib/word-count";

// A sitting at a given pace, long enough to clear the sample thresholds.
const sitting = (wpm: number, minutes: number): ReadingSample => ({
  words: Math.round(wpm * minutes),
  activeMs: minutes * 60_000,
});

const steady = (n: number) => Array.from({ length: n }, () => sitting(250, 5));

// --- the confidence gate -------------------------------------------------

test("a settled reader gets an estimate, and it is their own pace", () => {
  const speed = estimateReadingSpeed(steady(5));
  assert.equal(speed.confident, true);
  assert.equal(speed.wpm, 250);
  assert.equal(speed.sessions, 5);
});

test("one sitting short of the minimum stays hidden", () => {
  const speed = estimateReadingSpeed(steady(MIN_SESSIONS - 1));
  assert.equal(speed.confident, false);
  // The pace is known — it is only the right to show it that is missing.
  assert.equal(speed.wpm, 250);
  assert.equal(readingTimeLabel({ wordCount: 3000, progress: 0, speed }), null);
});

test("enough sittings but too little text stays hidden", () => {
  // Five one-minute sittings: consistent, but only 1,250 words between them.
  const speed = estimateReadingSpeed(
    Array.from({ length: 5 }, () => sitting(250, 1)),
  );
  assert.equal(speed.sessions, 5);
  assert.equal(speed.confident, false);
  assert.match(describeConfidenceGap(speed)!, /1,250 of 2,500 words/);
});

test("a reader whose pace swings around never gets an estimate", () => {
  const erratic = [150, 400, 220, 330, 190, 260, 300, 240].map((wpm) =>
    sitting(wpm, 5),
  );
  // Both well past the session and word minimums — it is the spread alone
  // that holds it back, and adding more sittings does not rescue it.
  for (const n of [5, 8]) {
    const speed = estimateReadingSpeed(erratic.slice(0, n));
    assert.equal(speed.confident, false, `${n} erratic sittings should stay hidden`);
    assert.ok(speed.relativeMargin! > 0.2);
  }
});

test("the interval uses a t multiplier, not the normal approximation", () => {
  // At n=5 the difference is a third of the interval — enough to decide
  // whether an unsettled estimate goes public, which is why it matters.
  const speed = estimateReadingSpeed([
    sitting(200, 5), sitting(260, 5), sitting(230, 5),
    sitting(290, 5), sitting(215, 5),
  ]);
  const rates = [200, 260, 230, 290, 215];
  const mean = rates.reduce((a, b) => a + b) / rates.length;
  const sd = Math.sqrt(
    rates.reduce((a, r) => a + (r - mean) ** 2, 0) / (rates.length - 1),
  );
  const se = sd / Math.sqrt(rates.length);
  assert.ok(
    Math.abs(speed.relativeMargin! - (2.776 * se) / mean) < 1e-9,
    "expected t(df=4)=2.776",
  );
  assert.ok(speed.relativeMargin! > (1.96 * se) / mean, "t must exceed z");
});

test("implausible sittings are discarded rather than averaged in", () => {
  const clean = estimateReadingSpeed(steady(5));
  const polluted = estimateReadingSpeed([
    ...steady(5),
    sitting(5_000, 1), // scrollbar flung to the bottom
    sitting(10, 5), // tab left open on a second monitor
    { words: 20, activeMs: 30_000 }, // too little text to mean anything
    { words: 900, activeMs: 3_000 }, // too brief to be reading
  ]);
  assert.deepEqual(polluted, clean);
});

test("no samples at all is a clean empty state, not a zero", () => {
  const speed = estimateReadingSpeed([]);
  assert.equal(speed.confident, false);
  assert.equal(speed.wpm, null);
  assert.equal(speed.relativeMargin, null);
  assert.match(describeConfidenceGap(speed)!, /0 of 5/);
});

// --- what the reader is shown --------------------------------------------

test("an estimate is shown only for what is left to read", () => {
  const speed = estimateReadingSpeed(steady(5)); // 250 wpm
  const label = (wordCount: number, progress: number) =>
    readingTimeLabel({ wordCount, progress, speed });

  assert.equal(label(3000, 0), "~12 min read");
  assert.equal(label(3000, 50), "~6 min left");
  assert.equal(label(45_000, 0), "~3 hr read");
  // Finished, and text-free items have nothing to estimate.
  assert.equal(label(3000, 100), null);
  assert.equal(label(0, 0), null);
});

test("nothing is shown while the estimate is unconfident, whatever the item", () => {
  const speed = estimateReadingSpeed(steady(2));
  for (const wordCount of [0, 500, 3000, 100_000]) {
    for (const progress of [0, 50, 99]) {
      assert.equal(readingTimeLabel({ wordCount, progress, speed }), null);
    }
  }
});

test("durations read as a person would say them", () => {
  assert.equal(formatDuration(0.4), "under a minute");
  assert.equal(formatDuration(12), "12 min");
  assert.equal(formatDuration(60), "1 hr");
  assert.equal(formatDuration(95), "1 hr 35 min");
});

// --- the sampler ---------------------------------------------------------

/** Drives a sampler through a read, taking a sample every simulated minute. */
function read(opts: {
  words?: number;
  startPercent?: number;
  endPercent: number;
  durationMs: number;
}) {
  const words = opts.words ?? 3000;
  const start = opts.startPercent ?? 0;
  const sampler = new ReadingSampler(words, start, 0);
  const taken: { fractionCovered: number; activeMs: number }[] = [];
  let percent = start;

  for (let t = TICK_MS; t <= opts.durationMs; t += TICK_MS) {
    sampler.markActivity(t); // scrolling along as they read
    sampler.tick(t);
    percent = start + (opts.endPercent - start) * (t / opts.durationMs);
    if (t % 60_000 === 0) {
      const got = sampler.take(percent);
      if (got) taken.push(got.sample);
    }
  }
  const last = sampler.take(percent); // the flush on leaving the page
  if (last) taken.push(last.sample);

  const totalWords = taken.reduce((a, s) => a + s.fractionCovered * words, 0);
  const totalMs = taken.reduce((a, s) => a + s.activeMs, 0);
  return {
    count: taken.length,
    wpm: totalMs === 0 ? null : totalWords / (totalMs / 60_000),
    words: Math.round(totalWords),
  };
}

test("a real read is measured back at the pace it was read", () => {
  for (const [minutes, expected] of [[12, 250], [30, 100], [6, 500]] as const) {
    const r = read({ endPercent: 100, durationMs: minutes * 60_000 });
    assert.equal(Math.round(r.wpm!), expected);
  }
});

test("resuming an article counts only the words newly passed", () => {
  const r = read({ startPercent: 50, endPercent: 100, durationMs: 6 * 60_000 });
  assert.equal(r.words, 1500);
  assert.equal(Math.round(r.wpm!), 250);
});

test("what is not reading produces no sample at all", () => {
  // Opened and abandoned; flung to the bottom; a scanned PDF with no words.
  assert.equal(read({ endPercent: 3, durationMs: 10_000 }).count, 0);
  assert.equal(read({ endPercent: 100, durationMs: 5_000 }).count, 0);
  assert.equal(read({ words: 0, endPercent: 100, durationMs: 12 * 60_000 }).count, 0);
});

test("opening the page grants one window of grace and no more", () => {
  // Construction counts as activity: a page that has just loaded is being
  // looked at. What that must not become is an open tab quietly billing
  // hours, so the grace is one window whether the tab sits for twenty
  // minutes or for twenty hours.
  const sampler = new ReadingSampler(3000, 0, 0);
  for (let t = TICK_MS; t <= 20 * 60_000; t += TICK_MS) sampler.tick(t);
  assert.equal(sampler.take(100)!.sample.activeMs, IDLE_TIMEOUT_MS);
});

test("a reader who never scrolls is never sampled", () => {
  // The real guard on an abandoned tab. Progress only advances through
  // scrolling, so an article nobody moved through covers no ground, and no
  // amount of elapsed time turns that into a sample.
  const sampler = new ReadingSampler(3000, 0, 0);
  for (let t = TICK_MS; t <= 20 * 60_000; t += TICK_MS) {
    sampler.markActivity(t);
    sampler.tick(t);
  }
  assert.equal(sampler.take(0), null);
});

test("the same stretch is never sent twice", () => {
  const sampler = new ReadingSampler(3000, 0, 0);
  for (let t = TICK_MS; t <= 10 * 60_000; t += TICK_MS) {
    sampler.markActivity(t);
    sampler.tick(t);
  }
  assert.ok(sampler.take(60));
  assert.equal(sampler.take(60), null);
  assert.equal(sampler.take(60), null);
});

test("a declined sample is held rather than thrown away", () => {
  // Below the word threshold on its own, so it is refused — but the time and
  // the ground covered survive to be sent once there is enough of both.
  const sampler = new ReadingSampler(3000, 0, 0);
  for (let t = TICK_MS; t <= 60_000; t += TICK_MS) {
    sampler.markActivity(t);
    sampler.tick(t);
  }
  assert.equal(sampler.take(2), null); // 2% of 3000 = 60 words
  for (let t = 60_000 + TICK_MS; t <= 5 * 60_000; t += TICK_MS) {
    sampler.markActivity(t);
    sampler.tick(t);
  }
  const { sample } = sampler.take(20)!;
  assert.equal(Math.round(sample.fractionCovered * 3000), 600);
  assert.equal(sample.activeMs, 5 * 60_000, "the first minute was not lost");
});

test("a send that never lands is carried by the next flush", () => {
  // Closing the tab is how most reads end, and the flush on the way out is
  // the one most likely to be cut off — so a failed send must not cost the
  // sitting.
  const sampler = new ReadingSampler(3000, 0, 0);
  for (let t = TICK_MS; t <= 5 * 60_000; t += TICK_MS) {
    sampler.markActivity(t);
    sampler.tick(t);
  }
  const lost = sampler.take(40)!;
  assert.ok(lost);
  lost.putBack();

  // Everything is back: the same ground and the same time, so the retry
  // carries exactly what the failed send would have.
  const retry = sampler.take(40)!;
  assert.ok(retry);
  assert.equal(retry.sample.activeMs, lost.sample.activeMs);
  assert.ok(Math.abs(retry.sample.fractionCovered - lost.sample.fractionCovered) < 1e-9);
});

test("a late failure cannot undo a later success", () => {
  const sampler = new ReadingSampler(3000, 0, 0);
  for (let t = TICK_MS; t <= 5 * 60_000; t += TICK_MS) {
    sampler.markActivity(t);
    sampler.tick(t);
  }
  const first = sampler.take(30)!;
  for (let t = 5 * 60_000 + TICK_MS; t <= 10 * 60_000; t += TICK_MS) {
    sampler.markActivity(t);
    sampler.tick(t);
  }
  const second = sampler.take(80)!;
  assert.ok(second);

  // The first send fails only now, after the second already succeeded. The
  // watermark must not rewind behind what has already been recorded.
  first.putBack();
  const after = sampler.take(80);
  assert.equal(after, null, "already-sampled ground must not be re-sent");
});

test("resetting progress discards the time it had banked", () => {
  const sampler = new ReadingSampler(3000, 0, 0);
  for (let t = TICK_MS; t <= 10 * 60_000; t += TICK_MS) {
    sampler.markActivity(t);
    sampler.tick(t);
  }
  sampler.restart();
  assert.equal(sampler.take(0), null);
  for (let t = 10 * 60_000 + TICK_MS; t <= 20 * 60_000; t += TICK_MS) {
    sampler.markActivity(t);
    sampler.tick(t);
  }
  const { sample } = sampler.take(50)!;
  // The reread is credited its own ten minutes, not twenty.
  assert.equal(sample.activeMs, 10 * 60_000);
});

test("walking away is billed at most one idle window, however long it lasts", () => {
  const billed = (activeMin: number, idleMin: number) => {
    const sampler = new ReadingSampler(3000, 0, 0);
    const activeMs = activeMin * 60_000;
    for (let t = TICK_MS; t <= (activeMin + idleMin) * 60_000; t += TICK_MS) {
      if (t <= activeMs) sampler.markActivity(t);
      sampler.tick(t);
    }
    return sampler.take(100)!.sample.activeMs;
  };

  assert.equal(billed(5, 0), 5 * 60_000);
  // The overcount is the window, and it does not grow with the absence.
  for (const idleMin of [1, 5, 30, 120]) {
    assert.equal(
      billed(5, idleMin),
      5 * 60_000 + IDLE_TIMEOUT_MS,
      `${idleMin} min away should cost one window, not more`,
    );
  }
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
