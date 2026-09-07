-- One highlight per exact span, enforced by the database.
--
-- createHighlight has always treated a second highlight of the same words as
-- the same highlight, but it did so by reading before writing, which can be
-- raced. That was tolerable while every write came from one reader tapping
-- one screen. It stops being tolerable once writes can be queued offline and
-- flushed together, and once two devices can highlight the same passage
-- without having agreed on an id.
--
-- Existing rows have to be reconciled before the index can exist. Duplicates
-- here can only have come from that race, so there should be none — but the
-- migration must be correct if there are.

-- 1. Don't lose a note. The survivor is the earliest row of each group, and
--    it may be the one without the note: a reader highlights a passage, the
--    duplicate is created by a racing retry, and the note is then added to
--    whichever row the UI happened to be holding. Carry the earliest note in
--    the group onto the survivor if the survivor has none of its own.
UPDATE "Highlight" h
SET "note" = rescued."note"
FROM (
  SELECT
    survivor."id" AS "survivorId",
    (
      SELECT other."note"
      FROM "Highlight" other
      WHERE other."itemId" = survivor."itemId"
        AND other."startOffset" = survivor."startOffset"
        AND other."endOffset" = survivor."endOffset"
        AND other."note" IS NOT NULL
      ORDER BY other."createdAt", other."id"
      LIMIT 1
    ) AS "note"
  FROM (
    SELECT DISTINCT ON ("itemId", "startOffset", "endOffset")
      "id", "itemId", "startOffset", "endOffset", "note"
    FROM "Highlight"
    ORDER BY "itemId", "startOffset", "endOffset", "createdAt", "id"
  ) survivor
  WHERE survivor."note" IS NULL
) rescued
WHERE h."id" = rescued."survivorId"
  AND rescued."note" IS NOT NULL;

-- 2. Keep the earliest row of each group and drop the rest. "id" breaks a
--    tie between rows written in the same millisecond, so the survivor is
--    the same one chosen in step 1.
DELETE FROM "Highlight" h
WHERE h."id" <> (
  SELECT survivor."id"
  FROM "Highlight" survivor
  WHERE survivor."itemId" = h."itemId"
    AND survivor."startOffset" = h."startOffset"
    AND survivor."endOffset" = h."endOffset"
  ORDER BY survivor."createdAt", survivor."id"
  LIMIT 1
);

-- 3. The constraint itself.
CREATE UNIQUE INDEX "Highlight_itemId_startOffset_endOffset_key"
  ON "Highlight"("itemId", "startOffset", "endOffset");
