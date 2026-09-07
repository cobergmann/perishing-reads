import { newId } from "./id";
import { MIN_SAMPLE_MS, MIN_SAMPLE_WORDS } from "./reading-speed";

// How reading time is measured for the personal reading-speed estimate.
//
// A tick of time counts only if the reader did something — scroll, key,
// pointer, touch — within IDLE_TIMEOUT_MS of it. The window is a trade
// between two opposite errors, both of which were measured against
// simulated reads before settling on sixty seconds:
//
//   Walking away with the tab open bills at most IDLE_TIMEOUT_MS of absence
//   as reading, and the cap is hard: five minutes of reading followed by two
//   hours away bills six minutes, exactly as it does for one minute away.
//   This makes the reader look slower, which lengthens estimates — the safe
//   direction to be wrong in.
//
//   Reading with no input at all for longer than the window loses the
//   surplus. A reader who touches nothing for ninety seconds at a stretch is
//   credited sixty of them, and comes out looking about a third faster than
//   they are. That is the unsafe direction, and it is why the window is not
//   shorter. It needs zero input of any kind, not merely no scrolling, which
//   is rare while a hand rests on a mouse or a phone.
//
// Neither error is silently absorbed: a reader it goes wrong for reads
// inconsistently across sittings, which widens the confidence interval in
// reading-speed.ts and keeps the estimate hidden rather than wrong.
export const TICK_MS = 5_000;
export const IDLE_TIMEOUT_MS = 60_000;

// Attempt a send this often. Each attempt is a no-op unless enough words and
// enough time have piled up to be worth recording, so a long read produces a
// handful of samples rather than one that a crashed tab would lose whole.
export const FLUSH_INTERVAL_MS = 60_000;

export type PendingSample = { fractionCovered: number; activeMs: number };

/**
 * A sample that has been taken out of the sampler and is on its way to the
 * server, plus the means to hand it back if it never arrives.
 */
export type TakenSample = {
  /**
   * Names this sitting for the server, and survives a putBack() so the retry
   * is recognisable as the same sitting rather than a second one.
   *
   * It has to, because putBack() cannot tell a send that failed from a send
   * that arrived and lost its reply. Under a fresh id the second case files
   * the same reading twice and the reader's measured pace creeps upward;
   * under the carried id the server replaces the earlier row with this one,
   * which is always the larger of the two.
   */
  id: string;
  sample: PendingSample;
  /**
   * Returns the sitting to the sampler after a failed send, so a later
   * flush carries it. Does nothing if another sample has been taken since:
   * that one already covers the ground from here onwards, and rewinding
   * behind it would send the same words twice.
   */
  putBack(): void;
};

/**
 * Accumulates one reader's active time and forward progress through an item,
 * and decides when there is enough of both to be worth recording.
 *
 * Kept free of the DOM so the rules can be exercised directly: the reader
 * component owns the events (scroll, visibility, navigation) and this owns
 * the arithmetic.
 */
export class ReadingSampler {
  private activeMs = 0;
  private sampledMaxPercent: number;
  private lastActivityAt: number;
  // Bumped by every take() and by restart(), so a putBack() arriving late
  // can tell whether the ground it wants back is still its own to claim.
  private generation = 0;
  // Set by a putBack() and spent by the next take(): the id of the sitting
  // that was handed back, so the retry goes out under it.
  private carriedId: string | null = null;

  /**
   * `makeId` is injected rather than reached for so the rules here stay
   * exercisable without a crypto implementation, in the same spirit as the
   * clock being passed in rather than read.
   */
  constructor(
    private readonly wordCount: number,
    startPercent: number,
    startedAt: number,
    private readonly makeId: () => string = newId,
  ) {
    this.sampledMaxPercent = startPercent;
    this.lastActivityAt = startedAt;
  }

  markActivity(at: number): void {
    this.lastActivityAt = at;
  }

  /** Credits one tick of reading time, unless the reader has gone idle. */
  tick(at: number, tickMs: number = TICK_MS): void {
    if (at - this.lastActivityAt > IDLE_TIMEOUT_MS) return;
    this.activeMs += tickMs;
  }

  /**
   * The sample worth sending, or null if there is not yet enough of one.
   *
   * Returning null does not discard what has piled up — that is the whole
   * point. A slow reader keeps accumulating across attempts until they
   * clear the bar, rather than having each minute thrown away for being too
   * small on its own. Only an actual sample resets the counters.
   */
  take(maxPercent: number): TakenSample | null {
    if (this.wordCount <= 0) return null;
    const fractionCovered = (maxPercent - this.sampledMaxPercent) / 100;
    if (fractionCovered <= 0) return null;
    if (this.activeMs < MIN_SAMPLE_MS) return null;
    if (fractionCovered * this.wordCount < MIN_SAMPLE_WORDS) return null;

    const sample = { fractionCovered, activeMs: this.activeMs };
    const previousMax = this.sampledMaxPercent;
    const generation = ++this.generation;
    const id = this.carriedId ?? this.makeId();
    this.carriedId = null;
    this.activeMs = 0;
    this.sampledMaxPercent = maxPercent;

    return {
      id,
      sample,
      putBack: () => {
        if (generation !== this.generation) return;
        this.activeMs += sample.activeMs;
        this.sampledMaxPercent = previousMax;
        this.carriedId = id;
      },
    };
  }

  /**
   * Progress was reset, so the article is unread again. The time banked so
   * far was earning words that are now un-counted, and goes with them rather
   * than being credited to the reread.
   */
  restart(): void {
    this.activeMs = 0;
    this.sampledMaxPercent = 0;
    this.generation++;
    // The sitting that id named is gone with the progress it measured, so a
    // later take() must not send the reread out under it — the server would
    // treat the reread as a correction to reading that no longer counts.
    this.carriedId = null;
  }
}
