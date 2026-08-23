// The app scrolls inside one element, not the document.
//
// iOS Safari does not reposition `position: fixed` elements while a document
// scroll is in flight: through momentum scrolling and the address-bar
// collapse animation the top progress bar and the bottom tab bar drift out
// of place, sometimes leaving a strip of article text below the tab bar.
// Nothing in CSS fixes that while the document itself is what scrolls.
//
// So the root layout is a column that exactly fills the viewport — header,
// scroller, tab bar — and only the middle child scrolls. The chrome is
// static layout, never repositioned, and the browser's own toolbars stop
// collapsing and expanding underneath us (the document has no scroll to
// drive them), which also keeps the viewport height stable.
//
// The cost of that is anything measuring or moving the scroll position has
// to address this element rather than `window` / `document.documentElement`.

export const SCROLL_ROOT_ID = "scroll-root";

export function scrollRoot(): HTMLElement | null {
  return document.getElementById(SCROLL_ROOT_ID);
}
