-- Word count per item, so the reading-time estimate can be rendered for a
-- whole library page without loading every item's text.
ALTER TABLE "Item" ADD COLUMN "wordCount" INTEGER NOT NULL DEFAULT 0;

-- Backfill existing items. Splitting on runs of whitespace matches
-- countWords() in lib/word-count.ts.
--
-- The trim is regexp_replace rather than btrim because btrim's default
-- character set is spaces only: it leaves newlines and tabs in place, which
-- both inflates content ending in a newline by one (the split yields a
-- trailing empty element) and gives whitespace-only content a count of 2
-- instead of 0. Item content is paragraphs joined with "\n\n", so that is
-- the common case, not the edge case.
UPDATE "Item"
SET "wordCount" = array_length(
      regexp_split_to_array(regexp_replace("content", '^\s+|\s+$', '', 'g'), '\s+'),
      1
    )
WHERE regexp_replace("content", '^\s+|\s+$', '', 'g') <> '';

CREATE TABLE "ReadingSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "words" INTEGER NOT NULL,
    "activeMs" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReadingSession_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ReadingSession_userId_createdAt_idx" ON "ReadingSession"("userId", "createdAt");

CREATE INDEX "ReadingSession_itemId_idx" ON "ReadingSession"("itemId");

ALTER TABLE "ReadingSession" ADD CONSTRAINT "ReadingSession_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Same reasoning as 20260819120000_enable_row_level_security: the app only
-- ever reaches this table through Prisma, so enabling RLS with no policies
-- simply closes it to Supabase's public REST API.
ALTER TABLE "ReadingSession" ENABLE ROW LEVEL SECURITY;
