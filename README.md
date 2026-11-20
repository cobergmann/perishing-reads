# Perishing Reads

A central, Kindle-inspired place to read and highlight — for anything you'd
otherwise read scattered across Substack, blogs, papers, or one-off articles.
Content is brought into the app and read there, so highlighting stays as
effortless as it is on a Kindle: select text, add an optional note, done.

Every highlight lands in one place regardless of what it came from, which is
the thing the app exists for. Highlights made in a PDF and highlights made in
a blog post sit in the same list.

## What it does

**Adding.** Three ways in, from `/add`:

- **URL** — fetched and reduced to readable content with
  `@mozilla/readability`, preserving inline images and author formatting
  (bold, italic, links, headings, blockquotes). **X Articles** come in this
  way too, from either the `/status/` link or the `/article/` one; ordinary
  posts don't (see *Known limitations*).
- **PDF upload** — stored and rendered as real pages (see below).
- **Paste text** — for anything that can't be fetched, including tweets.

Every item needs an author before it can be saved; if there genuinely isn't
one, tick **Unknown** rather than inventing something. Title, author, and
category are all editable on the review screen before saving.

**Categories.** An item is an **Article**, an **Essay**, a **Transcript**, a
**PDF**, or **Other**. These describe the *form* of a document, which is what
changes how you read it: a transcript is skimmed for who said what, an essay
is read through. They deliberately don't describe where it was published —
Substack and X were categories here once and were the wrong cut, since a
Substack post is an article and knowing which platform served it tells you
nothing. **Book** went the same way: nothing in the app had a use for it.

A URL no longer sets the category by its host. Everything that isn't a PDF
arrives as **Article** and is corrected on the review screen, because the
host doesn't say which of these a page is.

**Tags.** The review screen also offers your own tags — a row of chips you
tap, with a field for a name no tag exists for yet. Tags say *why* you are
reading something, which is the one thing the library cannot work out for
itself: author and source describe the document, and two papers by the same
author can be leisure reading and evidence for a memo.

A tag is a label, not a folder. An item can carry several or none, and
nothing is ever hidden because of one.

Tag names are lowercase — stored that way, not just compared that way. So
"Robotics" typed today and "robotics" typed next week are one tag *and* one
spelling, and the chip row isn't a mix of whatever case each tag happened to
be typed in the first time. Surrounding space is dropped and runs of space
inside collapse, so "Opportunity  B" and "opportunity b" are also one tag.
Typing the name of a tag you already have selects it instead of making a
second.

Punctuation and accents are kept: folding those would merge tags you mean to
keep apart, and that's the mistake you can't undo from the UI.

The row shows eight tags, the ones you used most recently first, and then
any you have made but not yet used — those would otherwise sink out of sight
the moment you created them, which is exactly when you want them. **Show
all** opens the rest. Anything you have already picked stays on screen when
the row is collapsed, so what is about to be saved can always be checked.

A name left sitting in the field counts. **Save & start reading** adds it
and puts it on the item, exactly as pressing **Add** would have — a name
typed but not added looks added, and losing it on save is a way to find out
that chips are committed and fields aren't. The field says so while there's
something in it. If that name can't be a tag — too long — the save stops
and says why rather than dropping the tag to get itself through.

Every library row shows the tags its item carries. That is deliberate rather
than decorative: a missing or wrong tag is only ever noticed while scanning
the list, which is the one moment anybody would fix it.

**Tagging something you already have.** Every library row's ⋯ menu offers
**Add tags** — the tags already on it, a field that searches the rest, and
the same inline create. Unlike the add screen's chip row, this searches
rather than laying every tag out, because by then the candidates are every
tag you have and the menu is too narrow to show them.

Changes save as you make them, with no **Save** to press: this is the path a
back catalogue gets filed through, one item at a time, and a menu that closes
when you click away from it is the wrong place to leave unsaved work. The
list of tags deliberately doesn't re-sort while the menu is open, so the next
one you want doesn't move out from under the cursor.

**The library's three shelves.** The list isn't one list. **Reading now**
comes first — anything started and not finished, most recently read at the
top — then **Ready to read** below it, which is everything untouched and
therefore everything that can be picked up tonight. Finished items don't sit
between them: they collect behind **Show finished**, which says how many
there are and opens them in place. A library that is mostly read shouldn't be
mostly scrolling past what's read, and the shelf is still one click away when
what you want is the thing from last month.

Progress is what decides the shelf, so nothing has to be filed by hand:
reading something moves it up, finishing it moves it out of the way, and
**Reset progress** in its ⋯ menu puts it back among the unread.

**Sorting.** One dropdown, three orders:

- **Recently read** (the default) — where was I. Anything never opened has no
  read date, so under this order the unread shelf falls back to newest-first,
  which is what you want there anyway.
- **Recently added** — what did I just put in here.
- **Shortest first** — what can I finish in fifteen minutes, answered against
  the reading-time estimate the rows already show. An item with no countable
  text, like a scanned PDF, sorts last rather than first: no words is the
  absence of an estimate, not a one-second read.

The sort orders every shelf at once and lives in the address as `?sort=…`,
so a library ordered the way you like it is a link you can keep.

**Where the controls sit.** Sorting and filtering answer different questions
— *in what order* and *which articles* — so they aren't in the same place.
The author dropdown and the tag chips sit together under one **Filter**
label, because they do the same job; the sort sits below them, on the line
directly above the list it orders, with a count of what matches on the left.
When finished items are collapsed that count says so — "7 articles · 2
finished" — since the number would otherwise disagree with the rows on
screen for no visible reason.

Every one of these applies the moment you change it. There's no **Filter**
button to press — the tag chips never had one, and a row where half the
controls apply themselves and half wait for a button is a row where the
button gets pressed out of doubt.

There's no title search and no category filter. Both were there and both
went: searching a library you already know the contents of means remembering
the exact words of a title, and what kind of thing something is — an article,
a PDF, a transcript — is rarely why you're looking for it. Tags say why you
were reading it, which is the question that actually gets asked.

**Filtering by tag.** The library's filter row carries the same chips, and
one click narrows to that tag. Eight are shown, most recently used first,
with **Show all** for the rest.

Picking two tags *widens* the list: anything carrying either one is shown.
That's the reading that matches what a tag is for — "everything for
opportunity B or C" is a question people have, "everything that is both" is
not. The author dropdown goes on narrowing as it always did, so tags are the
one filter that adds rather than subtracts.

Tags live in the address as `?tag=…`, by id rather than by name, so renaming
one doesn't break a link you kept. What's picked rides along when you change
the sort or the author, and **Clear filters** drops the tags and the author
together — leaving the sort alone, since how you want the library ordered
isn't part of what you were filtering for.

If a filter is narrowed by a tag that isn't on offer — one you archived while
the filter was open — the chip is shown anyway, marked *archived*, so what
the page is narrowed by is always on screen and always clickable. A tag that
has been deleted since can't be shown at all, so the page says how many of
them there were rather than just coming back empty.

**Managing tags.** Under **Tags** on `/account`: every tag with how many
articles carry it, and **Rename**, **Archive** and **Delete** on each.

*Rename* changes it everywhere at once, which is the point of tags being rows
rather than words stored on each article. You can't rename onto a name you
already use — it'd leave two tags you couldn't tell apart — and the refusal
names the one in the way.

*Archive* is for a project you've finished with. The tag and everything it's
on are kept, but it stops being offered when you're tagging or filtering.
Archived tags collect under their own heading with **Restore** and **Delete**
beside them — archiving is often the step before being sure a tag is done
with, so getting rid of one doesn't mean restoring it into every picker
first.

Nothing archives a tag on its own: nothing in a reading library can tell that
a thesis is finished, and a prompt that guessed would be wrong more often
than not. The one nudge is on the add screen, where expanding a long chip row
mentions that archiving exists.

*Delete* is for a tag that shouldn't have existed. It comes off everything
carrying it; the articles and highlights are untouched, and the confirmation
says how many articles it affects before you commit.

**Reading and highlighting.** An article renders from this device's own copy
of it first and the server's second, so reopening something you have read
before appears without waiting on a round trip. Release a selection and the
highlight is saved immediately — no confirm step. A small toolbar appears offering **Undo**,
**Copy** and **Note** on a fresh highlight, or **Copy**, **Note** and
**Delete** when you tap one that already exists. Articles track reading
progress as you scroll.

**Notes in the text.** A highlight you have written a note on carries a thin
rule underneath it — quiet enough to read past, findable when you are looking
for it, and drawn in a PDF as well as an article. Tapping the passage opens
the same toolbar as any other highlight with
the note above it, so reading a note and acting on the highlight are one
gesture rather than a trip to `/highlights` and back. The toolbar's middle
button then reads **Edit note** rather than **Note**. A long note scrolls
inside the panel instead of pushing the buttons off the screen.

The rule follows the highlight a tap would act on, which is what makes it
trustworthy: where a plain highlight sits inside an annotated one, the nested
words are left unruled, since tapping there opens the inner highlight and
there would be no note to show. The note's text is never put into the article
itself — highlights are anchored by character offsets into the item's text, and
inserting anything a stored offset does not account for would shift every
highlight after it.

**Reading-time estimates.** The library and each article header show how long
an item will take — or how long is left of one you're partway through, counted
against the furthest point you've reached. The figure is 238 words a minute,
the average for adults reading English non-fiction, and it is the same for
every reader; the `~` in front of it is there because no individual reads at
exactly that pace.

An item with no countable text — a scanned PDF with no text layer — shows
nothing, and neither does one you've finished.

An earlier version of this measured your own pace instead, from how much text
scrolled past and how long you were there for. It was removed: what it could
measure was scrolling rather than reading, and it held the estimate back until
five substantial sittings agreed closely enough, which for most readers meant
seeing no estimate at all. A rough number on every item beats a sharp one
almost nobody was shown. The reading-session records it collected are dropped
by the `20260922140000_drop_reading_sessions` migration.

**Copying a passage.** Copy works off the highlight, not off a browser
selection — releasing a selection consumes it, so there is nothing left for
⌘C on its own to act on. The toolbar's **Copy** button copies the passage
instead, as does `c` while the toolbar is up — ⌘C is not intercepted, since
by then it would have nothing to act on. Copy is the one action that leaves
the toolbar open, which is what makes **Undo** beside it the way to copy a
passage without keeping the highlight. Tapping a highlight
you made earlier offers the same **Copy** — something a browser selection
can't do at all. Titles, bylines and captions sit outside the highlightable
text and are still selected and copied natively.

**Keyboard shortcuts.** While the toolbar is up: `c` copies the passage, `n`
opens the note dialog, `d` deletes the highlight, and `esc` undoes a highlight
you just made — on one you opened by clicking an older highlight there is
nothing to undo, so `esc` only puts the toolbar away. In the note dialog,
⌘/Ctrl+Enter saves and `esc` cancels. Each button names its key beside its
label, but only on a device with a fine pointer: a touchscreen gets the plain
label rather than a hint pointing at a key that isn't there. All of them are
bare keys, and all are live only while a toolbar is showing, since that is the
only moment there is a highlight to act on. Note that `d` deletes the whole
highlight, note and all — a note has no separate delete of its own; clearing
the text and saving is how you remove one, and the rule under the passage goes
with it.

**Finding things again.** `/highlights` collects every highlight across every
item, grouped under the article it came from — most recently highlighted
article first, and within each one in reading order rather than the order the
passages were captured in. A dropdown narrows the page to a single article.
Clicking a quote opens that item, scrolls the passage into view and pulses it
briefly — in a PDF as well as an article.

The same tag chips as the library sit above it, and this is what tags are
for: picking one gathers every passage marked across everything carrying it,
still grouped by article and still in reading order — the shape you want when
writing up. The count above the chips follows the filter, so it reads as
"5 highlights across 2 articles" for the tag you picked rather than for the
whole library.

Only tags that are on something you've actually highlighted are offered here.
A tag on nothing but unread articles would be a chip leading to an empty
page, and this page can tell in advance. Tags and the article dropdown
combine: the dropdown lists the articles inside the tag filter, and pressing
**Filter** keeps the tags picked.

**Copy**, **Add note**/**Edit note** and **Delete** sit under every highlight
there, doing the same thing as the reader's toolbar without the trip back into
the article; the copy carries the article title with it, since a passage pasted
somewhere else with no source is the thing you end up hunting for later. Ten
articles' worth of highlights load at a time, with **Load more articles**
below them — the page is cut by article rather than by highlight so a piece is
never split across the boundary.

**Installing it, and reading offline.** The app ships a web manifest and a
service worker, so it can be installed to a phone's home screen or a desktop
dock and launched in its own window.

Any article can be kept from its menu in the library — **Download to this
device** — and read afterwards with no connection at all. A kept article
carries an **Offline** badge in the library, so what is already on the device
can be seen at a glance rather than by opening each menu in turn.

With no connection, every page that needs one shows the offline page, and
that page lists what is downloaded — which is how a download is reached when
the library itself cannot load. Downloads are also listed on the account
page, with what they are using and whether the browser has agreed to keep
them, and can be removed from either place.

Highlighting works there too. A highlight, a note or a change of progress
made without a network is saved on the device and queued, appears
immediately, and goes to the server when there is a connection again — a
notice below the header says how many are waiting, and says nothing when
none are.

A queued change of progress carries the moment it was made, not the moment
it was sent, so an hour read on a plane still sorts under **Recently read**
as having happened then rather than whenever the queue drained on landing.

Every write takes that same route, connection or not, so with one the queue
is somewhere a write passes through rather than somewhere it waits: queueing
a write sends it. Nothing is said while that happens. The notice is for a
write that is *still* owed after an attempt to send it, which on a working
connection is none of them — it hangs off the bottom edge of the header
rather than occupying a row, so appearing and going does not move the text
being read.

PDFs are deliberately not downloadable; see the limitations below.

### PDFs

PDFs are not flattened into text. They're rendered page by page with
[pdf.js](https://mozilla.github.io/pdf.js/) at their original geometry, so a
two-column paper still reads as a two-column paper. Each page carries an
invisible text layer over the rendered image, which is what makes the pages
selectable — and highlightable in exactly the same way as an article, saved
into the same list.

Two consequences worth knowing:

- **Text is reflowed into prose.** A PDF has no sentences, only typeset
  lines, and those breaks are presentation rather than content. Lines are
  joined back up (dropping the hyphens a justified document inserts
  mid-word), so a highlight reads as a sentence rather than being hard-wrapped
  at someone else's column width. Copying from a PDF gives the same reflowed
  text rather than the browser's raw serialisation of the text layer.
- **A highlight is stored as offsets into that text**, the same as an
  article's. The stored text and the offsets a selection produces therefore
  have to be derived identically or every highlight would land on the wrong
  words. `npm run check:pdf-text` runs just the checks that guard that
  invariant — worth running on its own if you touch `lib/pdf-text.ts`, though
  `npm test` covers them too.

Pages render lazily and are released once well out of view: an A4 page at 2×
device pixel ratio is roughly 12MB of canvas, so rendering a whole paper
eagerly would allocate hundreds of megabytes.

## Local development

You'll need a Postgres database and a Supabase project (used for
authentication and for PDF file storage — not for the app's own tables).
The Postgres is the one in `docker-compose.yml`; see *Which database to
point at* for why there's no hosted development one.

```bash
npm install
```

```bash
docker compose up -d
```

Create `.env` from the template, which already carries the compose URL and
explains the optional variables:

```bash
cp .env.example .env
```

```
DATABASE_URL="postgresql://perishing_reads:perishing_reads@localhost:5432/perishing_reads"
NEXT_PUBLIC_SUPABASE_URL="https://<project>.supabase.co"
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="<anon key>"
```

Only the two Supabase values need filling in. `.env` is gitignored;
`.env.example` is the one committed file in that family, so it holds
placeholders and never a real key.

Apply the schema and start the app:

```bash
npx prisma migrate deploy
```

```bash
npm run dev
```

Then open [http://localhost:3000](http://localhost:3000) and sign up.

`npm install` also copies pdf.js's runtime assets (its worker, standard
fonts, cmaps, wasm) into `public/pdfjs/`, which is gitignored. They're copied
rather than committed so they can't drift from the installed `pdfjs-dist`
version — a worker from a different version fails at runtime.

### Reclaiming disk space

```bash
npm run clean
```

A working checkout runs to around 1.5 GB, and most of the growth is not
`node_modules` (about 890 MB, nearly all of it Next, Prisma and pdf.js) but
`.next`, which reached 584 MB here before it was first cleared. Roughly 80% of
that was Turbopack's incremental compile cache, split across `.next/dev/cache`
and `.next/cache/turbopack`. The cache is never pruned on its own and it keeps
a dev build and a production build side by side, so it only grows.

`npm run clean` removes `.next` and the `tsbuildinfo` files. Everything it
deletes is gitignored and rebuilt on the next `npm run dev` or `npm run
build`, at the cost of one cold startup, so it is safe to run whenever the
project has been sitting idle. Don't run it while a dev server is up.

### Checks

```bash
npm test
```

```bash
npm run typecheck
```

```bash
npm run typecheck:sw
```

```bash
npm run lint
```

`npm test` runs the suite in `test/` on Node's own test runner — no test
framework is installed, and `tsx` (already a dependency) is what lets it read
the TypeScript directly. It covers the logic that can be exercised without a
browser: the PDF text assembly, article extraction, and the segment-and-mark
building that turns stored offsets into the HTML a reader sees. Anything that
needs a real selection, a rendered PDF page or a database is not in there and
still has to be tried in the app.

`npm run typecheck:sw` is separate because the service worker
(`lib/sw.ts`) is compiled against `webworker` types rather than the DOM, and
those two type libraries contradict each other on shared globals. It is
excluded from the main `tsconfig.json` and covered by `tsconfig.sw.json`
instead, so both have to be run to type-check the whole repo.

### Signing in without the sign-in form

Most of what is worth checking in this app sits behind a session — the
reader, downloads, everything offline — and a session that expires ends a
testing run. `npm run dev:session` signs the development account in and
prints the cookies that would have been set, so a browser can be handed a
working session directly:

```bash
npm run dev:session
```

It needs an account to sign in as. Put one in `.env.local`, which is
gitignored:

```
E2E_EMAIL="test@mail.com"
E2E_PASSWORD="…"
```

Pass a path to write the cookies to a file instead of printing them:
`node scripts/dev-session.mjs /tmp/session.json`. Setting them on the browser
is then one `document.cookie` per entry.

Use a development account. The script signs in as whoever it is given and
hands the session to whatever asked for it, and it refuses to run with
`NODE_ENV=production` or on Vercel for that reason. The cookies are produced
by `@supabase/ssr` rather than assembled by hand, so its own serialisation —
a prefix, base64, and chunking once the session grows — stays its business.

### Exercising the offline behaviour

The service worker is not registered by `npm run dev`, so offline support is
invisible there. A worker that outlives a dev-server restart serves the
previous build's hashed chunks to a build that no longer has them, which
presents as the app failing to load rather than as a stale cache.

Use a production build instead:

```bash
npm run preview
```

Then, with the page open, stop that server and reload. Static assets and the
`/offline` fallback are served from the worker's cache; anything that needs
the network fails and lands on the fallback. `localhost` counts as a secure
origin, so no HTTPS flag is needed. Chrome's DevTools **Network > Offline**
works too, but stopping the server is the more honest test — it fails the
connection the same way a real outage does.

**Reload the tab after every rebuild.** `npm run preview` builds and then
serves, so a tab left open from before is still running the previous build's
JavaScript against the new server. Nothing about that looks wrong — the page
is there and it responds — so a change tested this way appears to have had no
effect, and the obvious conclusion is that the change is broken. It is worth
knowing that this failure looks exactly like a real one.

### Which database to point at

The local Postgres in `docker-compose.yml`:

```bash
docker compose up -d
```

`DATABASE_URL="postgresql://perishing_reads:perishing_reads@localhost:5432/perishing_reads"`,
then `npx prisma migrate deploy` to bring it up to the schema.

This used to say that a hosted **development** database was the better
choice, because it was the same one previews built against. There is no
longer a development database to point at. The app's Postgres lives in a
Supabase project, Supabase's free plan includes two projects, and both are
spoken for — so the one development previews used was given up, and previews
no longer deploy (see *Previews*). Local Postgres is what's left, and it
costs nothing.

Never point local development at production. That advice did not change and
matters more now that the middle option is gone: `prisma migrate dev` is a
development command, it rewrites whatever it is given, and production is one
typo in `.env` away.

If you do point at a hosted database behind a transaction pooler (Supabase
port 6543), use the **session** URL (port 5432) locally. Prisma's migration
commands take an advisory lock that never returns through a transaction
pooler, so `prisma migrate dev` would hang rather than fail.

### One-time Supabase setup

PDF uploads need a storage bucket and its access policies. Run
[`supabase/storage-setup.sql`](supabase/storage-setup.sql) once in the
Supabase dashboard's SQL editor. It can't run through Prisma — `DATABASE_URL`
points at the app's own Postgres, which has no `storage` schema.

Uploads go straight from the browser to Supabase Storage using a one-shot
signed URL, so the file never passes through a Server Action and isn't
subject to the host's request body limit — which is what allows the 25MB cap
rather than the ~4MB one a Server Action would impose.

## Deploying

The app is a single Next.js deployable (UI + server actions, no separate
API).

1. Provision Postgres — [Neon](https://neon.tech) and
   [Supabase](https://supabase.com) both have usable free tiers.
2. Set `DATABASE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, and
   `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in the host's environment.
3. If `DATABASE_URL` goes through a transaction pooler (Supabase port 6543,
   or a `-pooler` host on Neon), also set `MIGRATE_DATABASE_URL` to the same
   database in session mode (port 5432).
4. Run `supabase/storage-setup.sql` against the Supabase project.
5. Deploy (e.g. [Vercel](https://vercel.com)). On Vercel, only production
   builds — see *Previews*.

### Migrations run during the build

`npm run build` applies pending migrations before building, so a schema
change reaches the database as part of shipping the code that needs it —
forgetting it takes the site down, because the deployed code queries columns
that don't exist yet. Deploys that don't change the schema cost a no-op,
since `migrate deploy` only applies what's pending.

Migrations hold an advisory lock for their whole duration and a transaction
pooler can't provide one: the lock is taken on one backend while the next
statement arrives on another, so Prisma waits forever rather than failing.
That's what `MIGRATE_DATABASE_URL` is for — the Prisma CLI uses it when set
and falls back to `DATABASE_URL`, while the running app always uses
`DATABASE_URL` and keeps its pooling. The build refuses outright to migrate
over a known transaction pooler rather than hanging on it.

### Previews

**Preview deployments are turned off.** Only production builds.
`vercel.json` sets an `ignoreCommand`, and
[`scripts/vercel-ignore-build.mjs`](scripts/vercel-ignore-build.mjs) answers
it: exit 0 to skip the build, exit 1 to run it. It skips when `VERCEL_ENV`
is `preview` and builds everything else, so an unrecognised value builds
rather than silently stopping a release.

A preview needs a database of its own, and there isn't one. The app's
Postgres lives in a Supabase project, the free plan includes two, and both
are spoken for. Without one a preview can't even build, because the build
applies migrations first; and with that step removed it would build and then
serve a 500 from every page that reads anything. A pull request therefore
gets no deployment and no preview URL — changes are checked by running the
app locally.

Do not fix this by pointing previews at the production database. The build
migrates whatever it is given, so an unmerged branch's schema change would
land in production the moment its preview built — survivable for an additive
change, not for a destructive one. The fix is a database previews can have
to themselves: Neon's free plan allows several projects and a preview wants
a small throwaway one. Give previews their own `DATABASE_URL` and
`MIGRATE_DATABASE_URL`, then delete `vercel.json` and the ignore script.

Authentication and file storage were deliberately never split this way: both
environments point at the same Supabase project, so when previews return you
sign in to one with your usual account and see an empty library, because
only the database differs.

## Known limitations

- **A write made offline reaches the server on this device's next
  connection, not immediately.** Highlights, notes and progress made without
  a network are saved here and queued; they appear straight away and sync
  when there is a connection, so a second device does not see them until
  then. The notice below the header says how many are waiting.
- **A queued write is given up on after five refusals.** A write the server
  keeps rejecting — for an article deleted from another device, say — is
  eventually dropped rather than retried forever, and nothing tells the
  reader it was. Rare enough to be worth the simplicity today; the first
  thing to revisit if it ever happens to anyone.
- **Only the reader page is ever cached, and only as an empty shell.** A
  Cache Storage entry is keyed by URL and nothing else, so a cached page is
  shown to whoever opens the browser next. What is stored for `/items/<id>`
  is an item id and the code to render one: the article, its highlights, the
  progress and the reader's own name all arrive afterwards from a store
  belonging to a single account. The library and highlights lists render
  their titles on the server, which is exactly why they are not cached.
- **The library itself needs a connection.** With the network off it shows
  the offline page — which lists what is downloaded, so downloads stay
  reachable, but the full library is not browsable until there is a
  connection.
- **Downloads belong to the device they were made on.** Keeping an article on
  a laptop does not keep it on a phone; each device downloads for itself.
  This is what the storage actually is — a browser's own store, on one
  machine — and the wording in the app says so.
- **PDFs will not be downloadable for offline reading.** Deliberate, to keep
  the first version of offline support to a size worth shipping. pdf.js's
  runtime assets are excluded from the worker's precache for the same reason —
  they were 195 of 221 entries, several megabytes an install could never use.
- **The service worker is disabled in `npm run dev`.** Offline behaviour can
  only be exercised against a production build; see *Exercising the offline
  behaviour* above.
- **Scanned PDFs** render and can be read, but have no text layer, so nothing
  in them can be selected or highlighted. There's no OCR. The review screen
  says so before you save.
- **Reading order in PDFs** follows the file's content stream rather than
  visual column order. It's correct for everything tested, but isn't
  guaranteed for every document.
- **No paragraph structure within a PDF page.** A text layer doesn't record
  where paragraphs begin and recovering it from glyph geometry is guesswork,
  so a highlight spanning several will read as one long quote.
- **Reading progress is articles only.** Scroll depth is meaningless while a
  PDF is still painting pages in.
- **Reading-time estimates are one pace for everyone and for everything.** A
  dense paper, a newsletter and a second-language reader all get the same
  238 words a minute, so the number says how long an item is rather than how
  long *you* will take over it. A scanned PDF has no word count, so it gets
  no estimate at all.
- **PDF highlighting isn't tuned for mobile** yet, though PDFs do render.
- **Mobile browser chrome stays put while reading.** The header and the
  progress bar are a fixed shell around one scrolling pane, so they can't
  drift mid-scroll the way iOS moves `position: fixed` elements. The cost is
  that the page itself never scrolls, so Safari's address bar no longer
  collapses out of the way as you read.
- **An article has no bottom tab bar.** Everywhere else on a phone, Library,
  Add and Highlights sit in a bar along the bottom; reading gives that room
  back to the text and offers one **‹ Library** link in the header instead.
  Getting from an article to Highlights is therefore two taps, not one.
- **Only X's long-form Articles can be imported, not ordinary posts.** X
  server-renders both, so a plain fetch reaches either without a login, a
  token or a browser — but a post is a few dozen words standing against a
  page of sign-in prompts and replies, and Readability scores the chrome
  higher, so importing one would save "Log in or sign up for X". A link to a
  post is refused with a message pointing at **Paste text** instead. An
  Article is recognised by the schema.org microdata X wraps it in, and
  checked against the word count X declares there, so a partial extraction
  is refused rather than saved looking complete.
- **An `x.com/i/article/…` link can't be imported**, though `/status/` and
  `/article/` links can. That is the form `t.co` redirects to, and X answers
  it with a 404 for anyone not logged in — there is no username in the URL to
  reach the readable form by. Open it in X and copy the link from the post.
- **Kindle e-books** can't be pulled in for in-app reading (DRM). Importing
  Kindle highlights from `My Clippings.txt` is a natural future addition, not
  built yet.
- **There's no way to search the library by title.** The search box was
  removed along with the category filter: tags, the author dropdown and the
  three shelves are what's left to narrow by. For a long back catalogue that
  isn't tagged yet, finding one specific article means scrolling.
- **Tag management lives on the account page for now.** It sits under your
  profile because there isn't yet a better home for it; a settings area of
  its own is the eventual answer, not this.
- **A tag filter reaches whole articles, not individual passages.** Filtering
  `/highlights` by a tag shows every highlight in every article carrying it —
  including ones you marked long before the tag existed, or for a different
  reason entirely. Tags belong to articles; highlights inherit them. Usually
  what you want, and worth knowing when it isn't.
- **Deleting a tag can't be undone.** Archiving is the reversible one; delete
  takes the tag off everything carrying it with no way back. The confirmation
  says how many articles it comes off, and that's the only safety net.
- **Tagging is one item at a time.** There's no multi-select, so filing a
  library built up before tags existed means opening each item's menu in
  turn. Deliberate — a selection mode is a lot of interaction for one moment
  in the app's life — but it does mean a large back catalogue gets tagged
  slowly, as you revisit things.
- **A tag made on the review screen and then abandoned is not created.** New
  names are written with the item, so backing out of the review screen leaves
  nothing behind — but it also means a tag you typed there is gone if you
  don't save.

## Stack

Next.js (App Router) · Prisma + Postgres · Supabase (auth + file storage) ·
Tailwind CSS · `@mozilla/readability` for URL extraction · `pdfjs-dist` for
rendering, extracting, and highlighting PDFs in the browser · Serwist
(`@serwist/turbopack`) for the service worker · Dexie over IndexedDB for the
reader's own copy of what it has open.

Serwist is wired through a Route Handler rather than a bundler plugin
(`app/[path]/route.ts`), because Turbopack — the default bundler since
Next.js 16 — supports no webpack plugins, and `@serwist/next` is one.
