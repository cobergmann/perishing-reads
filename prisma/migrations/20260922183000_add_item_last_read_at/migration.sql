-- When progress on an item last moved.
--
-- Additive, and deliberately not backfilled. The honest value for everything
-- already here is "unknown": nothing has ever recorded when an item was read,
-- and stamping every part-read article with its own createdAt would invent a
-- reading history to sort by. Null sorts after every real date (see
-- lib/library-view.ts), so an existing item simply falls to the bottom of
-- "recently read" until it is next opened, and takes its proper place from
-- then on.
ALTER TABLE "Item" ADD COLUMN "lastReadAt" TIMESTAMP(3);
