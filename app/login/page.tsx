import { Suspense } from "react";
import Link from "next/link";
import { signInWithPassword, signInWithGoogle } from "@/app/auth/actions";

// Awaiting searchParams at the top would make the entire sign-in form
// dynamic for the sake of a banner that is usually absent. Only <Notices>
// reads them, so the form itself renders into the static shell.
export default function LoginPage(props: PageProps<"/login">) {
  return (
    <div className="mx-auto max-w-sm space-y-8">
      <div>
        <h1 className="text-2xl font-reading">Sign in</h1>
        <p className="mt-1 text-sm text-muted">Welcome back to Perishing Reads.</p>
      </div>

      <Suspense fallback={null}>
        <Notices searchParams={props.searchParams} />
      </Suspense>

      <form action={signInWithPassword} className="space-y-4">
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
            className="mt-1 w-full border border-border-strong bg-transparent px-3 py-2 focus:outline-none focus:border-foreground"
          />
        </div>
        <button
          type="submit"
          className="w-full border border-foreground bg-foreground px-4 py-2 text-sm text-background"
        >
          Sign in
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
  const error = typeof sp.error === "string" ? sp.error : "";
  const message = typeof sp.message === "string" ? sp.message : "";

  return (
    <>
      {error && (
        <p className="border border-danger bg-danger-bg px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      {message && (
        <p className="border border-border-strong px-3 py-2 text-sm text-muted">{message}</p>
      )}
    </>
  );
}
