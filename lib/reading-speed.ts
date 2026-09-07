// Turning observed reading into a time estimate, and deciding whether the
// estimate has earned the right to be shown at all.
//
// The rule this module exists to enforce: a reader is never shown a number
// the data does not support. Silence is the correct output until the
// evidence clears every bar below — a wrong estimate is worse than none,
// because it gets planned around.
//
// Nothing here touches the database or the DOM, so both the server render
// and the client-side sampler can share one definition of "good sample".

/** One stretch of active reading, as recorded by the reader. */
export type ReadingSample = {
  words: number;
  activeMs: number;
};

export type ReadingSpeed = {
  /** True only when every gate below is cleared. Guards all display. */
  confident: boolean;
  /** Words per minute. Non-null as soon as one sample qualifies. */
  wpm: number | null;
  /** How many qualifying samples are behind `wpm`. */
  sessions: number;
  /** Words covered across those samples. */
  words: number;
  /**
   * Half-width of the 95% confidence interval, as a fraction of the mean.
   * 0.1 means "the true speed is within ±10% of `wpm`". Null below two
   * samples, where spread is unmeasurable.
   */
  relativeMargin: number | null;
};

// --- What counts as a usable observation ---------------------------------

// Below these, a sample says more about how the reader scrolled than about
// how fast they read: a flick of the wheel covers hundreds of words in a
// second, and a few seconds on screen is not reading.
export const MIN_SAMPLE_WORDS = 150;
export const MIN_SAMPLE_MS = 20_000;

// Human sustained reading sits roughly between these. Outside them the
// reader was skimming, hunting for a passage, or left the tab open on a
// second monitor — real behaviour, but not evidence of reading speed.
export const MIN_PLAUSIBLE_WPM = 80;
export const MAX_PLAUSIBLE_WPM = 900;

// --- The confidence gate -------------------------------------------------

// Enough independent sittings that one unusual article cannot set the pace.
export const MIN_SESSIONS = 5;
// Enough total text that the sittings were not all a page and a half.
export const MIN_WORDS = 2_500;
// And enough agreement between them: the 95% interval must be inside ±20%
// of the mean. On a 30-minute article that is a ±6-minute claim, which is
// about as loose as an estimate can get and still be worth reading.
export const MAX_RELATIVE_MARGIN = 0.2;

export function sampleWpm(sample: ReadingSample): number {
  return sample.words / (sample.activeMs / 60_000);
}

export function isQualifyingSample(sample: ReadingSample): boolean {
  if (!Number.isFinite(sample.words) || !Number.isFinite(sample.activeMs)) {
    return false;
  }
  if (sample.words < MIN_SAMPLE_WORDS) return false;
  if (sample.activeMs < MIN_SAMPLE_MS) return false;
  const wpm = sampleWpm(sample);
  return wpm >= MIN_PLAUSIBLE_WPM && wpm <= MAX_PLAUSIBLE_WPM;
}

// Two-sided 95% critical values by degrees of freedom. At the sample sizes
// this feature actually runs on — five or six sittings — the normal
// approximation understates the interval by a third, which would let the
// estimate go public well before it has settled. Indexed by df, so
// T_95[4] is the value for n = 5.
const T_95 = [
  NaN, 12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262,
  2.228, 2.201, 2.179, 2.16, 2.145, 2.131, 2.12, 2.11, 2.101, 2.093,
  2.086, 2.08, 2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045,
  2.042,
];

function criticalValue(df: number): number {
  return df >= T_95.length ? 1.96 : T_95[df];
}

/**
 * Each qualifying sample is one observation of the reader's speed, and they
 * are averaged unweighted: the thresholds above already guarantee every
 * sample is substantial, and weighting by length would let a single long
 * sitting — the one most likely to include a distraction — dominate.
 */
/**
 * What is known about a reader who has not been measured yet — and the answer
 * the reader page falls back to when it has no stored estimate to show.
 */
export const UNKNOWN_READING_SPEED: ReadingSpeed = {
  confident: false,
  wpm: null,
  sessions: 0,
  words: 0,
  relativeMargin: null,
};

export function estimateReadingSpeed(samples: ReadingSample[]): ReadingSpeed {
  const usable = samples.filter(isQualifyingSample);
  const sessions = usable.length;
  const words = usable.reduce((sum, s) => sum + s.words, 0);

  if (sessions === 0) return UNKNOWN_READING_SPEED;

  const rates = usable.map(sampleWpm);
  const mean = rates.reduce((sum, r) => sum + r, 0) / sessions;

  let relativeMargin: number | null = null;
  if (sessions >= 2) {
    const variance =
      rates.reduce((sum, r) => sum + (r - mean) ** 2, 0) / (sessions - 1);
    const standardError = Math.sqrt(variance) / Math.sqrt(sessions);
    relativeMargin = (criticalValue(sessions - 1) * standardError) / mean;
  }

  const confident =
    sessions >= MIN_SESSIONS &&
    words >= MIN_WORDS &&
    relativeMargin !== null &&
    relativeMargin <= MAX_RELATIVE_MARGIN;

  return { confident, wpm: Math.round(mean), sessions, words, relativeMargin };
}

// --- Rendering -----------------------------------------------------------

export function estimateMinutes(wordCount: number, wpm: number): number {
  return wordCount / wpm;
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
 * whenever the estimate would be a guess: an unconfident speed, an item
 * with no countable text (a scanned PDF), or one already finished.
 *
 * Part-read items get the time still ahead of them rather than the whole,
 * measured against the same furthest-point progress the library shows.
 */
export function readingTimeLabel({
  wordCount,
  progress,
  speed,
}: {
  wordCount: number;
  progress: number;
  speed: ReadingSpeed;
}): string | null {
  if (!speed.confident || speed.wpm === null) return null;
  if (wordCount <= 0) return null;
  if (progress >= 100) return null;

  const remainingWords = wordCount * (1 - Math.max(0, progress) / 100);
  const minutes = estimateMinutes(remainingWords, speed.wpm);
  const suffix = progress > 0 ? "left" : "read";
  return `~${formatDuration(minutes)} ${suffix}`;
}

/**
 * Why the estimate is not being shown yet, in the reader's terms. Named for
 * the one gate that is furthest from being met, checked in the order a
 * reader actually clears them: sittings first, then volume, then agreement.
 *
 * This exists so that hiding the estimate reads as a deliberate rule rather
 * than as a missing feature — the reader asked not to be shown a number
 * before it is trustworthy, which is only reassuring if they can tell the
 * difference between "not yet" and "broken".
 */
export function describeConfidenceGap(speed: ReadingSpeed): string | null {
  if (speed.confident) return null;

  if (speed.sessions < MIN_SESSIONS) {
    const remaining = MIN_SESSIONS - speed.sessions;
    return `${speed.sessions} of ${MIN_SESSIONS} reading sessions recorded — ${remaining} more to go.`;
  }
  if (speed.words < MIN_WORDS) {
    return `${speed.words.toLocaleString()} of ${MIN_WORDS.toLocaleString()} words read at a measurable pace.`;
  }
  return "Your pace still varies too much between sittings to call it.";
}
