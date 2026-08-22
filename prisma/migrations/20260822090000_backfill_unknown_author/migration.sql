-- Every item added from now on carries at least one author; the add form
-- offers "Unknown" for pieces whose author genuinely can't be established.
-- Items saved before that rule existed can have no author at all, which the
-- library's author filter and the item header both skip over silently. Put
-- them on the same footing.
--
-- No schema change: Author.id is a cuid minted by the Prisma client, which
-- isn't available here, so this row gets a uuid instead. Nothing reads the
-- shape of the id.
INSERT INTO "Author" ("id", "name")
VALUES (gen_random_uuid()::text, 'Unknown')
ON CONFLICT ("name") DO NOTHING;

INSERT INTO "_AuthorToItem" ("A", "B")
SELECT (SELECT "id" FROM "Author" WHERE "name" = 'Unknown'), i."id"
FROM "Item" i
WHERE NOT EXISTS (
  SELECT 1 FROM "_AuthorToItem" ai WHERE ai."B" = i."id"
);
