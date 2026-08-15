"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "@/app/auth/actions";

const links = [
  { href: "/", label: "Library" },
  { href: "/highlights", label: "All Highlights" },
];

export function Nav({ email }: { email: string | null }) {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background">
      <div className="mx-auto flex max-w-3xl items-center justify-between px-6 py-4">
        <Link
          href="/"
          className="text-sm font-medium tracking-[0.15em] uppercase"
        >
          Perishing Reads
        </Link>
        <nav className="flex items-center gap-6 text-sm">
          {email ? (
            <>
              {links.map((link) => {
                const active =
                  link.href === "/"
                    ? pathname === "/"
                    : pathname.startsWith(link.href);
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    className={
                      active
                        ? "text-foreground underline underline-offset-4"
                        : "text-muted hover:text-foreground"
                    }
                  >
                    {link.label}
                  </Link>
                );
              })}
              <Link
                href="/add"
                className="border border-border-strong px-3 py-1 text-foreground hover:bg-foreground hover:text-background transition-colors"
              >
                + Add
              </Link>
              <span className="hidden text-muted sm:inline">{email}</span>
              <form action={signOut}>
                <button type="submit" className="text-muted hover:text-foreground">
                  Sign out
                </button>
              </form>
            </>
          ) : (
            <Link
              href="/login"
              className="border border-border-strong px-3 py-1 text-foreground hover:bg-foreground hover:text-background transition-colors"
            >
              Sign in
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
