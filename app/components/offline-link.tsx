"use client";

import Link from "next/link";
import { useOffline } from "next/offline";
import type { ComponentProps } from "react";

// A link that still does something when there is no network.
//
// next/link navigates by fetching the route's data rather than the document,
// and with experimental.useOffline that fetch is not allowed to fail — the
// framework holds it pending and retries when the connection returns, which
// is right for a Server Action mid-write and wrong for a tap on a tab bar.
// The tap produces no navigation, no error and no spinner: the app simply
// stops responding, and the reader is left pressing a button that does
// nothing, on the screen that is meant to explain that they are offline.
//
// A plain <a> is a document request instead, which is the one thing the
// service worker can answer: the cached page if there is one, and the offline
// page if there is not. Either way the tap does something.
export function OfflineLink({
  href,
  children,
  ...rest
}: ComponentProps<typeof Link> & { href: string }) {
  const isOffline = useOffline();

  if (isOffline) {
    return (
      <a href={href} {...rest}>
        {children}
      </a>
    );
  }

  return (
    <Link href={href} {...rest}>
      {children}
    </Link>
  );
}
