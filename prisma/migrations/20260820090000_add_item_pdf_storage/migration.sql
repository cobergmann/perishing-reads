-- Adds the pointer to a PDF item's original file in Supabase Storage.
-- Both are nullable: every pre-existing item, and every non-PDF item, has
-- no stored file.
ALTER TABLE "Item" ADD COLUMN "storagePath" TEXT;
ALTER TABLE "Item" ADD COLUMN "pageCount" INTEGER;
