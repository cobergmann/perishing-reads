/*
  Warnings:

  - Added the required column `userId` to the `Item` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
-- Existing rows are backfilled with a placeholder owner; replace with your
-- real Supabase user id after signing in for the first time:
--   UPDATE "Item" SET "userId" = '<your-supabase-user-id>' WHERE "userId" = 'REPLACE_ME';
ALTER TABLE "Item" ADD COLUMN     "userId" TEXT NOT NULL DEFAULT 'REPLACE_ME';
ALTER TABLE "Item" ALTER COLUMN "userId" DROP DEFAULT;

-- CreateIndex
CREATE INDEX "Item_userId_idx" ON "Item"("userId");
