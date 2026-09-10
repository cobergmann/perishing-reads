// Signs the development test account in and prints the cookies that would
// have been set, so a browser can be handed a working session without anyone
// typing into the sign-in form.
//
// Why this exists: verifying anything past the login screen — the reader, a
// download, the offline behaviour — needs a session, and a session that
// expires ends the run. Re-signing in by hand each time is the slowest part
// of testing this app.
//
// The password is not in this file and must not be. It is read from the
// environment, which on a developer's machine means .env.local — gitignored,
// like every other secret here. The script never prints it.
//
// The cookies are produced by @supabase/ssr rather than assembled here. Its
// serialisation is its own business (a prefix, base64, and chunking across
// several cookies once the session is large enough), and a hand-rolled copy
// of it would be wrong the first time any of that changed.
import { config } from "dotenv";
import { createServerClient } from "@supabase/ssr";
import { writeFileSync } from "node:fs";

// .env.local first and .env second, which is the order Next.js reads them in
// and the reason the secret can live in the gitignored one. Plain dotenv only
// loads .env on its own, so asking for .env.local has to be explicit; it does
// not overwrite a variable already set, so the first file to mention one wins.
config({ path: ".env.local" });
config();

const EMAIL = process.env.E2E_EMAIL ?? "test@mail.com";
const PASSWORD = process.env.E2E_PASSWORD;

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!SUPABASE_URL || !SUPABASE_KEY) {
  fail(
    "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.\n" +
      "They live in .env — see the README.",
  );
}

if (!PASSWORD) {
  fail(
    [
      "No E2E_PASSWORD in the environment, so there is nothing to sign in with.",
      "",
      "Add it to .env.local (gitignored), alongside the account it belongs to:",
      "",
      '  E2E_EMAIL="test@mail.com"',
      '  E2E_PASSWORD="…"',
      "",
      "Use a development account. This signs in as whoever it is given and",
      "hands the session to whatever asked for it.",
    ].join("\n"),
  );
}

// Refuse to run against anything that is not clearly a development database.
// The whole point is a script that signs itself in unattended; pointed at
// production that is not a convenience, it is a credential sitting in an
// environment file with a live account behind it.
if (process.env.NODE_ENV === "production" || process.env.VERCEL) {
  fail("Refusing to run outside local development.");
}

const cookies = [];

const supabase = createServerClient(SUPABASE_URL, SUPABASE_KEY, {
  cookies: {
    getAll: () => [],
    setAll: (toSet) => cookies.push(...toSet),
  },
});

const { data, error } = await supabase.auth.signInWithPassword({
  email: EMAIL,
  password: PASSWORD,
});

if (error) fail(`Could not sign in as ${EMAIL}: ${error.message}`);
if (!data.session) fail(`Signed in as ${EMAIL} but got no session back.`);
if (cookies.length === 0) fail("Signed in but no session cookies were set.");

const out = process.argv[2];
const payload = JSON.stringify(
  cookies.map(({ name, value }) => ({ name, value })),
  null,
  2,
);

if (out) {
  writeFileSync(out, payload);
  console.log(`Signed in as ${EMAIL}. ${cookies.length} cookie(s) written to ${out}`);
} else {
  console.log(payload);
}
