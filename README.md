# Perishing Reads

A central, Kindle-inspired place to read and highlight — for anything you'd
otherwise read scattered across Substack, X, PDFs, or one-off articles.
Content is brought into the app (via URL, pasted HTML, PDF upload, or pasted
text) and read there, so highlighting stays as effortless as it is on a
Kindle: select text, add an optional note, done.

## Local development

Requires [Docker Desktop](https://www.docker.com/products/docker-desktop/)
for the local Postgres database.

```bash
docker compose up -d      # start local Postgres
npm install
npx prisma migrate dev    # apply schema, prompts to seed on first run
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). If you skipped seeding
during migration, run it manually:

```bash
npx tsx prisma/seed.ts
```

The seed script is a no-op once you already have items in the database.

## Deploying

The app is a single Next.js deployable (UI + server actions, no separate
API). To deploy:

1. Provision a hosted Postgres instance yourself — e.g.
   [Neon](https://neon.tech) or [Supabase](https://supabase.com) both have
   usable free tiers.
2. Set `DATABASE_URL` in your hosting provider's environment variables to
   that instance's connection string.
3. If that connection string goes through a **transaction pooler** (Supabase
   port 6543, or a `-pooler` host on Neon), also set `MIGRATE_DATABASE_URL`
   to the same database in **session** mode (Supabase port 5432). See below.
4. Deploy the Next.js app to a host of your choice (e.g.
   [Vercel](https://vercel.com)).

### Migrations run during the build

`npm run build` applies pending migrations before building. A schema change
therefore reaches the database as part of shipping the code that needs it,
rather than being a separate step someone has to remember — forgetting it
takes the site down, because the deployed code queries columns that don't
exist yet. Deploys that don't change the schema cost a no-op, since
`migrate deploy` only applies what's pending.

Migrations need a connection that can hold an advisory lock for their whole
duration, and a transaction pooler can't provide one: the lock is taken on
one backend while the next statement arrives on another, so Prisma waits
forever rather than failing. That's what `MIGRATE_DATABASE_URL` is for — the
Prisma CLI uses it when set and falls back to `DATABASE_URL` otherwise,
while the running app always uses `DATABASE_URL` and keeps its pooling. The
build refuses to start a migration over a known transaction pooler rather
than hanging on it.

### Previews and production

Where a host builds previews as well as production, the build migrates
whichever database that environment points at. Give previews their own
`DATABASE_URL` (and `MIGRATE_DATABASE_URL`) so a branch can't migrate the
production database before it's merged. Sharing one database between the two
means an unmerged branch's schema change lands in production the moment its
preview builds — survivable for additive changes, not for destructive ones.

There's no authentication in v1 — this is built for a single user. If you
deploy it somewhere reachable on the open internet, put it behind something
like a shared-secret cookie gate or your host's built-in access control.

## Known v1 limitations

- **X (Twitter) URLs** are JS-rendered and generally block server-side
  scraping, so URL ingestion mostly works for article-style pages (Substack,
  blogs, news). For tweets, use the "Paste text" option instead.
- **PDF extraction** only handles text-based PDFs — scanned/image PDFs won't
  extract (no OCR).
- **Kindle e-books** can't be pulled into the app for in-app reading (DRM).
  Kindle highlight import (via `My Clippings.txt`) is a natural future
  addition, not built yet.
- Highlights that would span across paragraph boundaries are clamped to the
  paragraph where the selection starts.
- No tags, collections, or accounts — intentionally out of scope until real
  usage shows they're needed.

## Stack

Next.js (App Router) · Prisma + Postgres · Tailwind CSS · `@mozilla/readability`
for URL/HTML extraction · `pdf-parse` for PDFs.
