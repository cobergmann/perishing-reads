// How a single highlight is addressed from outside the reader.
//
// The All Highlights page links straight at a highlight — `/items/<id>#
// highlight-<highlightId>` — and both readers have to land the reader on
// that passage once the page opens. The naming and the reveal live here so
// the article reader, the PDF reader and the page that builds the links
// can't drift apart.

const ANCHOR_PREFIX = "highlight-";

export function highlightAnchorId(highlightId: string) {
  return `${ANCHOR_PREFIX}${highlightId}`;
}

export function highlightHref(itemId: string, highlightId: string) {
  return `/items/${itemId}#${highlightAnchorId(highlightId)}`;
}

// The highlight the current URL is pointing at, if any. Client-side only.
export function targetHighlightId(): string | null {
  const raw = window.location.hash.slice(1);
  // A hand-mangled URL can carry a percent sign that isn't a valid escape,
  // which decodeURIComponent throws on. Nothing here is worth taking the
  // reader's page down for.
  let fragment: string;
  try {
    fragment = decodeURIComponent(raw);
  } catch {
    fragment = raw;
  }
  if (!fragment.startsWith(ANCHOR_PREFIX)) return null;
  return fragment.slice(ANCHOR_PREFIX.length) || null;
}

// Long enough to catch the eye after the scroll settles, short enough not to
// sit there pulsing while the passage is being read.
const FLASH_MS = 2000;

// A highlight taller than this much of the viewport is scrolled to its start
// rather than centred — centring a long passage drops the reader into the
// middle of it, with the opening lines above the fold.
const CENTER_MAX_VIEWPORT_FRACTION = 0.6;

// Puts a highlight on screen and pulses it.
//
// One highlight is drawn as several elements: an article's <mark> splits
// wherever formatting or another highlight interrupts it, and a PDF
// highlight gets one absolutely positioned box per typeset line. The first
// element is the passage's start, so that's what the scroll aims at, while
// every element pulses so a highlight spanning paragraphs reads as one
// thing.
export function revealHighlight(elements: HTMLElement[]) {
  const [first] = elements;
  if (!first) return;

  const tall =
    first.getBoundingClientRect().height >
    window.innerHeight * CENTER_MAX_VIEWPORT_FRACTION;
  first.scrollIntoView({ block: tall ? "start" : "center" });

  for (const el of elements) el.dataset.highlightFlash = "true";
  setTimeout(() => {
    for (const el of elements) delete el.dataset.highlightFlash;
  }, FLASH_MS);
}
