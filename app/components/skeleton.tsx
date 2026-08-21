// Fallback building block. `animate-pulse` on the wrapper, plain blocks
// inside — the point of a skeleton here is to hold the exact space the real
// content will take so that resolving a Suspense boundary doesn't reflow the
// page underneath it.
export function SkeletonBlock({ className = "" }: { className?: string }) {
  return <div className={`bg-border/60 ${className}`} aria-hidden />;
}

export function SkeletonRows({ rows = 5 }: { rows?: number }) {
  return (
    <ul className="animate-pulse divide-y divide-border" aria-hidden>
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="py-5">
          <SkeletonBlock className="h-6 w-2/3" />
          <SkeletonBlock className="mt-2 h-4 w-1/3" />
        </li>
      ))}
    </ul>
  );
}
