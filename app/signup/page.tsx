import { Suspense } from "react";
import Link from "next/link";
import { checkUsernameAvailable, signUpWithPassword, signInWithGoogle } from "@/app/auth/actions";
import {
  Banner,
  BUTTON_PRIMARY,
  BUTTON_SECONDARY,
  NameFields,
  PageHeading,
  TextField,
} from "@/app/components/ui";
import { stringParam } from "@/lib/search-params";
import { UsernameField } from "./username-field";

// Same reasoning as the sign-in page: only the error banner needs
// searchParams, so it is the only thing behind a boundary.
//
// This is also where somebody with no session arrives — the proxy sends them
// here rather than to sign-in (see lib/supabase/proxy.ts), so it is the first
// screen most people see of the app.
export default function SignupPage(props: PageProps<"/signup">) {
  return (
    <div className="mx-auto max-w-sm space-y-8">
      <PageHeading title="Create an account">
        Start your own private reading library.
      </PageHeading>

      <Suspense fallback={null}>
        <Notices searchParams={props.searchParams} />
      </Suspense>

      {/* Google first, and styled as the primary action — see the sign-in
          page. It matters more here: this is the first screen of the app, and
          five fields are a long way to ask somebody to read before they find
          the one-tap alternative underneath. */}
      <form action={signInWithGoogle}>
        <button type="submit" className={`w-full px-4 py-3 text-sm ${BUTTON_PRIMARY}`}>
          Continue with Google
        </button>
      </form>

      <div className="flex items-center gap-3 text-xs text-muted">
        <div className="h-px flex-1 bg-border" />
        or
        <div className="h-px flex-1 bg-border" />
      </div>

      <form action={signUpWithPassword} className="space-y-4">
        <NameFields />
        <UsernameField checkAvailability={checkUsernameAvailable} />
        <TextField name="email" label="Email" type="email" required />
        <TextField name="password" label="Password" type="password" required minLength={6} />
        <button type="submit" className={`w-full px-4 py-2 text-sm ${BUTTON_SECONDARY}`}>
          Sign up
        </button>
      </form>

      <p className="text-sm text-muted">
        Already have an account?{" "}
        <Link href="/login" className="underline underline-offset-2">
          Sign in
        </Link>
        .
      </p>
    </div>
  );
}

async function Notices({
  searchParams,
}: {
  searchParams: PageProps<"/signup">["searchParams"];
}) {
  const error = stringParam(await searchParams, "error");
  return error ? <Banner>{error}</Banner> : null;
}
