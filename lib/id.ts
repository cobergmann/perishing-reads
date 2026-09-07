/**
 * An id minted by the client rather than the database.
 *
 * A write that will one day be queued offline has to carry its identity with
 * it. Without that, a send whose response is lost has no way to say "this is
 * the same write, not another one" when it is retried, and the retry lands a
 * second row. Letting the server assign the id makes that impossible to fix
 * afterwards, because the client never learned what the first attempt was
 * called.
 *
 * crypto.randomUUID needs a secure context, which every context this runs in
 * is: https in production, and localhost — which counts as secure — in
 * development.
 */
export function newId(): string {
  return crypto.randomUUID();
}
