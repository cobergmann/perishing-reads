-- Supabase Security Advisor: "RLS Disabled in Public" for every table.
--
-- These tables are only ever accessed by the app through Prisma, which
-- connects as the Postgres superuser and therefore bypasses RLS regardless
-- of the settings below. Nothing in the app uses the Supabase client to
-- query them (only supabase.auth.* is used), so no policies are needed here
-- -- enabling RLS with no policies makes the tables fully inaccessible to
-- the `anon` and `authenticated` roles used by Supabase's public REST API,
-- which is what was leaking all rows to unauthenticated requests.
ALTER TABLE "Item" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Highlight" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Profile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Author" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "_AuthorToItem" ENABLE ROW LEVEL SECURITY;
-- Guarded because `prisma migrate dev` replays every migration into a fresh
-- shadow database, and Prisma's own bookkeeping table doesn't exist there at
-- this point — an unguarded ALTER fails the replay with 42P01, which made it
-- impossible to author any new migration at all.
DO $$
BEGIN
  IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE "_prisma_migrations" ENABLE ROW LEVEL SECURITY';
  END IF;
END $$;
