import { Suspense } from "react";
import Link from "next/link";
import { checkUsernameAvailable, signUpWithPassword, signInWithGoogle } from "@/app/auth/actions";
import { UsernameField } from "./username-field";

// Same reasoning as the sign-in page: only the error banner needs
// searchParams, so it is the only thing behind a boundary.
export default function SignupPage(props: PageProps<"/signup">) {
  return (
    <div className="mx-auto max-w-sm space-y-8">
      <div>
        <h1 className="text-2xl font-reading">Create an account</h1>
        <p className="mt-1 text-sm text-muted">
          Start your own private reading library.
        </p>
      </div>

      <Suspense fallback={null}>
        <Notices searchParams={props.searchParams} />
      </Suspense>

      <form action={signUpWithPassword} className="space-y-4">
        <div className="flex gap-4">
          <div className="flex-1">
            <label htmlFor="firstName" className="block text-sm text-muted">
              First name
            </label>
            <input
              id="firstName"
              name="firstName"
              type="text"
              required
              className="mt-1 w-full border border-border-strong bg-transparent px-3 py-2 focus:outline-none focus:border-foreground"
            />
          </div>
          <div className="flex-1">
            <label htmlFor="lastName" className="block text-sm text-muted">
              Last name
            </label>
            <input
              id="lastName"
              name="lastName"
              type="text"
              required
              className="mt-1 w-full border border-border-strong bg-transparent px-3 py-2 focus:outline-none focus:border-foreground"
            />
          </div>
        </div>
        <UsernameField checkAvailability={checkUsernameAvailable} />
        <div>
          <label htmlFor="email" className="block text-sm text-muted">
            Email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            className="mt-1 w-full border border-border-strong bg-transparent px-3 py-2 focus:outline-none focus:border-foreground"
          />
        </div>
        <div>
          <label htmlFor="password" className="block text-sm text-muted">
            Password
          </label>
          <input
            id="password"
            name="password"
            type="password"
            required
            minLength={6}
            className="mt-1 w-full border border-border-strong bg-transparent px-3 py-2 focus:outline-none focus:border-foreground"
          />
        </div>
        <button
          type="submit"
          className="w-full border border-foreground bg-foreground px-4 py-2 text-sm text-background"
        >
          Sign up
        </button>
      </form>

      <div className="flex items-center gap-3 text-xs text-muted">
        <div className="h-px flex-1 bg-border" />
        or
        <div className="h-px flex-1 bg-border" />
      </div>

      <form action={signInWithGoogle}>
        <button
          type="submit"
          className="w-full border border-border-strong px-4 py-2 text-sm"
        >
          Continue with Google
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
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : "";

  if (!error) return null;

  return (
    <p className="border border-danger bg-danger-bg px-3 py-2 text-sm text-danger">
      {error}
    </p>
  );
}
