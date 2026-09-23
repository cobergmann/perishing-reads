import { Suspense } from "react";
import Link from "next/link";
import { signInWithPassword, signInWithGoogle } from "@/app/auth/actions";
import {
  Banner,
  BUTTON_PRIMARY,
  BUTTON_SECONDARY,
  PageHeading,
  TextField,
} from "@/app/components/ui";
import { stringParam } from "@/lib/search-params";

// Awaiting searchParams at the top would make the entire sign-in form
// dynamic for the sake of a banner that is usually absent. Only <Notices>
// reads them, so the form itself renders into the static shell.
export default function LoginPage(props: PageProps<"/login">) {
  return (
    <div className="mx-auto max-w-sm space-y-8">
      <PageHeading title="Sign in">
        Welcome back to Perishing Reads.
      </PageHeading>

      <Suspense fallback={null}>
        <Notices searchParams={props.searchParams} />
      </Suspense>

      {/* Google first, and styled as the primary action, on both halves of
          the flow. It is one tap on a phone against an email and a password
          typed from memory, and it is the same button that created most
          accounts — so putting it under the form asked the majority of
          readers to scroll past the slow way in to reach the one they had
          already used. Email and password stay, below, unchanged. */}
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

      <form action={signInWithPassword} className="space-y-4">
        <TextField name="email" label="Email" type="email" required />
        <TextField name="password" label="Password" type="password" required />
        <button type="submit" className={`w-full px-4 py-2 text-sm ${BUTTON_SECONDARY}`}>
          Sign in
        </button>
      </form>

      <p className="text-sm text-muted">
        Don&rsquo;t have an account?{" "}
        <Link href="/signup" className="underline underline-offset-2">
          Sign up
        </Link>
        .
      </p>
    </div>
  );
}

async function Notices({
  searchParams,
}: {
  searchParams: PageProps<"/login">["searchParams"];
}) {
  const sp = await searchParams;
  const error = stringParam(sp, "error");
  const message = stringParam(sp, "message");

  return (
    <>
      {error && <Banner>{error}</Banner>}
      {message && <Banner tone="muted">{message}</Banner>}
    </>
  );
}
