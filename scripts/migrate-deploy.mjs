// Applies pending migrations before the app is built, so a deploy can't ship
// code that queries columns the database doesn't have yet. `migrate deploy`
// applies only what's pending and exits cleanly when there's nothing to do,
// so this costs a no-op on every deploy that doesn't change the schema.
//
// The check below exists because getting this wrong doesn't fail — it hangs.
// A build pointed at Supabase's transaction pooler sat for over an hour with
// no output past the datasource line, because Prisma takes an advisory lock
// and, through that pooler, the lock is acquired on one backend while the
// next statement lands on another. Failing in seconds with something
// actionable beats burning a build slot on a lock that will never arrive.
// Loads .env for local runs. On a deploy host there is no .env file and the
// variables are already in the environment, so this is a no-op there.
import "dotenv/config";
import { spawnSync } from "node:child_process";

const url = process.env.MIGRATE_DATABASE_URL ?? process.env.DATABASE_URL;

if (!url) {
  console.error(
    "No database URL: set MIGRATE_DATABASE_URL (preferred) or DATABASE_URL.",
  );
  process.exit(1);
}

if (/pooler\.supabase\.com:6543/.test(url)) {
  console.error(
    [
      "Refusing to migrate over Supabase's transaction pooler (port 6543).",
      "Prisma's advisory lock never returns through it, so this would hang",
      "rather than fail.",
      "",
      "Set MIGRATE_DATABASE_URL to the same database on port 5432 (session",
      "pooler). DATABASE_URL can stay on 6543 — the running app wants it.",
    ].join("\n"),
  );
  process.exit(1);
}

const result = spawnSync("prisma", ["migrate", "deploy"], {
  stdio: "inherit",
  shell: true,
});

process.exit(result.status ?? 1);
