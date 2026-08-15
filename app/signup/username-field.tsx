"use client";

import { useEffect, useRef, useState } from "react";
import { validateUsername } from "@/lib/username";

export function UsernameField({
  initialValue = "",
  checkAvailability,
}: {
  initialValue?: string;
  checkAvailability: (username: string) => Promise<boolean>;
}) {
  const [value, setValue] = useState(initialValue);
  const [checked, setChecked] = useState<{ username: string; available: boolean } | null>(null);
  const requestId = useRef(0);

  const trimmed = value.trim();
  const formatError = trimmed ? validateUsername(trimmed) : null;
  const isChecking = trimmed !== "" && !formatError && checked?.username !== trimmed;

  useEffect(() => {
    const trimmed = value.trim();
    if (!trimmed || validateUsername(trimmed)) return;

    const id = ++requestId.current;
    const timeout = setTimeout(async () => {
      const available = await checkAvailability(trimmed);
      if (requestId.current !== id) return;
      setChecked({ username: trimmed, available });
    }, 400);

    return () => clearTimeout(timeout);
  }, [value, checkAvailability]);

  return (
    <div>
      <label htmlFor="username" className="block text-sm text-muted">
        Username
      </label>
      <input
        id="username"
        name="username"
        type="text"
        required
        autoComplete="off"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="mt-1 w-full border border-border-strong bg-transparent px-3 py-2 focus:outline-none focus:border-foreground"
      />
      <p className="mt-1 text-xs">
        {trimmed && formatError && <span className="text-muted">{formatError}</span>}
        {trimmed && !formatError && isChecking && (
          <span className="text-muted">Checking availability…</span>
        )}
        {trimmed && !formatError && !isChecking && checked?.available && (
          <span className="text-success">Username available</span>
        )}
        {trimmed && !formatError && !isChecking && checked && !checked.available && (
          <span className="text-danger">Username already taken</span>
        )}
      </p>
    </div>
  );
}
