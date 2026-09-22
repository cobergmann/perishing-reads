// Somewhere for "a write was just queued" to be heard.
//
// The queue cannot send itself. Sending needs a Server Action, which needs a
// component alive to call it, so the sending lives in SyncStatus and the
// queueing lives wherever the reader happens to be writing. Without a nudge
// between them the only thing that notices a new write is SyncStatus's
// fallback interval — which means an ordinary write, made with a perfectly
// good connection, waits out the rest of a thirty-second tick before it goes
// anywhere.
//
// An event rather than a direct call, because the dependency only runs one
// way: lib/local writes to this device and knows nothing about servers, and
// keeping it that way is what lets every write take the same path whether or
// not there is a network behind it.
const OUTBOX_CHANGED = "perishing-reads:outbox-changed";

export function announceOutboxChange(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(OUTBOX_CHANGED));
}

export function onOutboxChange(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(OUTBOX_CHANGED, listener);
  return () => window.removeEventListener(OUTBOX_CHANGED, listener);
}
