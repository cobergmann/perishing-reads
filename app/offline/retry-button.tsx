"use client";

import { useEffect, useState } from "react";
import { BUTTON_PRIMARY } from "@/app/components/ui";

// Reloading is the whole action, so the button reports the one thing that
// decides whether it will work. navigator.onLine is a weak signal — it only
// reports the OS network interface, and says "online" on wifi with no route
// out — but it is right about the case that matters here, which is the radio
// being off entirely. A false "online" just means the reload fails and the
// reader lands back on this page.
export function RetryButton() {
  const [online, setOnline] = useState(true);

  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);

  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={() => window.location.reload()}
        className={`${BUTTON_PRIMARY} px-4 py-2 text-sm`}
      >
        Try again
      </button>
      {!online && (
        <span className="text-sm text-muted">Still no connection.</span>
      )}
    </div>
  );
}
