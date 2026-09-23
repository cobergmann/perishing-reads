// The reader's top chrome is drawn by the header (see nav-user.tsx), but the
// reading progress that fills it is client state living further down the
// tree, inside the article. These are the two nodes the header leaves empty
// for ProgressTracker to portal into.
//
// Doing it this way — rather than a `position: fixed` overlay — is what
// keeps article text from running underneath the progress bar and up into
// the status bar: the bar is a real row in the header, so it takes up its
// own space and the scroller starts below it.

// The status cluster — the percentage and Reset, which used to float over
// the article text — at the right of the slim row the header shows below
// sm:, where the top nav hides itself while reading. The row's other half
// is the way back to the library, and belongs to the header rather than to
// this portal (see nav-user.tsx).
export const READER_STATUS_SLOT_ID = "reader-status";

// The 3px track along the header's bottom edge.
export const READING_PROGRESS_SLOT_ID = "reading-progress";
