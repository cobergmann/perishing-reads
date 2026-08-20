import "dotenv/config";
import { defineConfig, env } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: {
    // Migrations need a connection that can hold an advisory lock for the
    // length of the migration, which a transaction pooler cannot give them:
    // the lock is taken on one backend and the next statement arrives on
    // another, so Prisma waits forever instead of failing. The app itself
    // wants the pooler — many short-lived serverless connections is exactly
    // what it's for — so the two use different URLs where they differ.
    //
    // Only the Prisma CLI reads this. The running app connects through
    // DATABASE_URL directly (lib/prisma.ts), pooler and all.
    url: process.env.MIGRATE_DATABASE_URL ?? env("DATABASE_URL"),
  },
  migrations: {
    seed: "tsx prisma/seed.ts",
  },
});
