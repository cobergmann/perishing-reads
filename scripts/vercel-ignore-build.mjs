// Decides whether Vercel should build this deployment at all. Preview
// deployments are skipped; production is built.
//
// Previews are skipped because there is nothing for them to run against:
// this project's Postgres lives in a Supabase project, Supabase's free plan
// includes two of those, and both are spoken for. The database previews used
// to point at is gone.
//
// Skipping is the honest answer rather than a workaround. `npm run build`
// applies migrations first (scripts/migrate-deploy.mjs), so a preview with
// no database cannot even build; and if that step were removed, the preview
// would build and then serve a 500 from every page that reads anything. A
// deployment nobody can open is not worth the build minutes, and a green
// check on one is worse than no check at all.
//
// Vercel's contract for this command is the opposite of the usual one: exit
// 0 means *ignore* the build, exit 1 means go ahead with it. VERCEL_ENV is
// one of the system variables available at build time, and holds
// "production", "preview" or "development"; the command runs from the
// project's root directory. Nothing here may import anything outside node's
// own builtins — it runs without the project's dependencies installed.
//
// It skips only the value it means to skip, rather than everything that is
// not production. The two ways to be wrong are not equal: building a preview
// that was not meant to be built costs one failed build, which is visible
// and harmless, while not building production costs a site that quietly
// stops updating. So an unrecognised VERCEL_ENV builds.
//
// To bring previews back, give them a database of their own and delete this
// file along with the `ignoreCommand` in vercel.json. Somewhere that is not
// Supabase is the straightforward way: Neon's free plan allows several
// projects, and a preview wants a small throwaway one. Pointing previews at
// production instead is the thing not to do — the build migrates whatever it
// is given, so an unmerged branch's schema change would land in production
// the moment its preview built.

const env = process.env.VERCEL_ENV;

if (env === "preview") {
  console.log(
    "Skipping this preview deployment: previews have no database to run " +
      "against. See scripts/vercel-ignore-build.mjs.",
  );
  process.exit(0);
}

console.log(`Building this ${env ?? "unknown"} deployment.`);
process.exit(1);
