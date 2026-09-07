// What creating a highlight should do, given what is already stored.
//
// This is the decision the write path turns on once the same request can
// arrive more than once, so it is kept here as a table rather than as
// branches wound through a Server Action: it can then be read in one sitting
// and exercised without a database.

export type CreateResolution =
  | { outcome: "created"; id: string }
  | { outcome: "replayed"; id: string }
  | { outcome: "merged"; id: string }
  | { outcome: "id-conflict" };

export type Span = { startOffset: number; endOffset: number };

/**
 * Whether a span can name a real stretch of an item's text.
 *
 * The end is exclusive and the two may not meet: a zero-length highlight
 * marks nothing, and a reversed one is a client that has muddled its
 * endpoints.
 */
export function isValidSpan(span: Span, contentLength: number): boolean {
  return (
    Number.isInteger(span.startOffset) &&
    Number.isInteger(span.endOffset) &&
    span.startOffset >= 0 &&
    span.endOffset <= contentLength &&
    span.startOffset < span.endOffset
  );
}

/**
 * Decides what a create request means, given the two rows that could already
 * stand in its way.
 *
 * - `storedUnderSameId` is the caller's own row already saved under the id
 *   the request carries. Its presence means this exact write has landed
 *   before and is being retried.
 * - `spanHolderId` is a *different* row already covering the same span. Two
 *   devices can highlight one passage while both are offline, and they will
 *   not have agreed on an id.
 *
 * The two are distinguished because they mean different things to the
 * reader. A replay is invisible — the highlight the reader made is simply
 * still there. A merge means the passage was already highlighted, so Undo
 * must not be offered: it would delete a highlight (and any note on it) that
 * was made earlier and deliberately.
 */
export function resolveCreate(input: {
  requestedId: string;
  span: Span;
  storedUnderSameId: Span | null;
  spanHolderId: string | null;
}): CreateResolution {
  const { requestedId, span, storedUnderSameId, spanHolderId } = input;

  if (storedUnderSameId) {
    // The id is taken by a row covering different words. A v4 UUID does not
    // collide, so this is a client that has reused an id — either a bug or a
    // tampered payload. Overwriting the stored highlight to satisfy it would
    // let one request destroy another, so nothing happens.
    if (
      storedUnderSameId.startOffset !== span.startOffset ||
      storedUnderSameId.endOffset !== span.endOffset
    ) {
      return { outcome: "id-conflict" };
    }
    return { outcome: "replayed", id: requestedId };
  }

  if (spanHolderId) return { outcome: "merged", id: spanHolderId };

  return { outcome: "created", id: requestedId };
}
