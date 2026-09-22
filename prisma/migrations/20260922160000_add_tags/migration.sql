-- Tags: a reader's own label for why they are reading something.
--
-- Additive only. No existing item gains a tag here; every item starts
-- untagged and is tagged from the add screen going forward.

-- CreateTable
CREATE TABLE "Tag" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameLower" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archivedAt" TIMESTAMP(3),

    CONSTRAINT "Tag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_ItemToTag" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_ItemToTag_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE UNIQUE INDEX "Tag_userId_nameLower_key" ON "Tag"("userId", "nameLower");

-- CreateIndex
CREATE INDEX "_ItemToTag_B_index" ON "_ItemToTag"("B");

-- AddForeignKey
ALTER TABLE "_ItemToTag" ADD CONSTRAINT "_ItemToTag_A_fkey" FOREIGN KEY ("A") REFERENCES "Item"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_ItemToTag" ADD CONSTRAINT "_ItemToTag_B_fkey" FOREIGN KEY ("B") REFERENCES "Tag"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Row Level Security, as for every other table (see
-- 20260819120000_enable_row_level_security). The app reaches these tables
-- only through Prisma, which connects as the superuser and bypasses RLS;
-- enabling it with no policies is what keeps them out of Supabase's public
-- REST API, which would otherwise serve every row to `anon`.
ALTER TABLE "Tag" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "_ItemToTag" ENABLE ROW LEVEL SECURITY;
