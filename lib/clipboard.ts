// Writing a passage to the clipboard, from a button rather than from a
// browser-owned selection.
//
// The readers clear the native selection the moment a highlight is saved, so
// there is nothing left for the browser's own Copy to act on — the text comes
// from the highlight instead, and gets here as a plain string.

// The async Clipboard API needs a secure context. Production and localhost
// both qualify; dev served over a LAN IP (reaching the dev server from a
// phone, which is the only way to test the touch handling) does not, and
// there `navigator.clipboard` is simply absent.
function copyViaSelection(text: string): boolean {
  const el = document.createElement("textarea");
  el.value = text;
  // Read-only keeps iOS from raising the keyboard for an element the reader
  // never sees; the off-screen fixed position keeps it from scrolling the
  // page on focus.
  el.setAttribute("readonly", "");
  el.style.position = "fixed";
  el.style.top = "0";
  el.style.opacity = "0";
  document.body.appendChild(el);

  // iOS ignores textarea.select() on a read-only field; selecting the node's
  // contents through a Range is what it actually honours.
  const range = document.createRange();
  range.selectNodeContents(el);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
  el.setSelectionRange(0, text.length);

  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    selection?.removeAllRanges();
    el.remove();
  }
}

// Resolves to whether the text actually reached the clipboard, so the caller
// can avoid claiming a copy that didn't happen.
export async function copyText(text: string): Promise<boolean> {
  // Chosen synchronously rather than by awaiting and catching: falling back
  // after a rejected promise would run execCommand a task later, outside the
  // gesture that Safari checks for.
  if (window.isSecureContext && navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Permission denied or the document lost focus — the selection route
      // still tends to work, and a failure there is reported honestly.
    }
  }
  return copyViaSelection(text);
}
