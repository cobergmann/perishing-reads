-- Two changes that both rewrite existing rows.
--
-- 1. Tag names become lowercase, and the `nameLower` column that existed
--    only to be compared against goes away.
-- 2. SourceType loses SUBSTACK, X and BOOK and gains ESSAY and TRANSCRIPT.
--
-- Both are destructive in the sense that there is no column left holding
-- what was there before. Neither loses information a reader would miss: a
-- tag's lowercase form is already stored alongside it, and the sources being
-- dropped are being folded into ones that describe the same documents.

-- --- Tags: one lowercase name ---------------------------------------------

-- `nameLower` is already unique per user and already holds exactly what
-- `name` is about to become — trimmed, whitespace-collapsed, lowercased. So
-- this cannot collide: two tags whose names differed only in case could
-- never both exist, because the index below was on the lowercase form from
-- the start. Copying the column across rather than calling lower() on `name`
-- also keeps the whitespace tidying, which lower() would not do.
UPDATE "Tag" SET "name" = "nameLower" WHERE "name" <> "nameLower";

-- The old index first: the new one covers the same pair, and Postgres will
-- not have two uniques on (userId, name) under different names.
DROP INDEX "Tag_userId_nameLower_key";

ALTER TABLE "Tag" DROP COLUMN "nameLower";

CREATE UNIQUE INDEX "Tag_userId_name_key" ON "Tag"("userId", "name");

-- --- Sources: the form of a document, not its publisher -------------------

-- Postgres cannot drop a value from an enum, so the type is rebuilt and the
-- column moved over. The mapping:
--
--   SUBSTACK -> ARTICLE   a Substack post is an article; the platform was
--                         never the distinction worth storing.
--   X        -> ARTICLE   likewise for an X Article.
--   BOOK     -> OTHER     the category is gone and nothing replaces it.
--                         Calling a book an article would be a worse record
--                         than admitting the app no longer has a word for it.
--
-- ARTICLE, PDF and OTHER keep their values, so most rows are untouched.
CREATE TYPE "SourceType_new" AS ENUM ('ARTICLE', 'ESSAY', 'TRANSCRIPT', 'PDF', 'OTHER');

ALTER TABLE "Item"
  ALTER COLUMN "source" TYPE "SourceType_new"
  USING (
    CASE "source"::text
      WHEN 'SUBSTACK' THEN 'ARTICLE'
      WHEN 'X' THEN 'ARTICLE'
      WHEN 'BOOK' THEN 'OTHER'
      ELSE "source"::text
    END
  )::"SourceType_new";

DROP TYPE "SourceType";

ALTER TYPE "SourceType_new" RENAME TO "SourceType";
