import type { ComponentProps, ReactNode } from "react";

// The shared look of the app's forms and buttons.
//
// These were written out in full at every call site, which is how the two
// sign-in pages, onboarding and the account page came to hold four copies of
// the same first-name/last-name row — and how `text-red-700` survived
// alongside the `--danger` token that follows the colour scheme, painting a
// light-mode red onto the dark background.

const CONTROL = "border border-border-strong bg-transparent focus:outline-none focus:border-foreground";

// A field the user types a value into: full width, in a labelled column.
export const FIELD = `${CONTROL} w-full px-3 py-2`;

// The shorter control used in the filter rows, which sit inline in a wrapping
// flex row and size themselves.
export const FILTER_FIELD = `${CONTROL} flex-1 px-3 py-1.5`;

export const LABEL = "block text-sm text-muted";

// Buttons carry their own padding at the call site — the same button is
// px-4 py-2 in a form and px-2 py-1 in a dropdown — so these are the colours
// and the border only.
export const BUTTON_PRIMARY =
  "border border-foreground bg-foreground text-background disabled:opacity-50";
export const BUTTON_SECONDARY = "border border-border-strong disabled:opacity-50";
export const BUTTON_DANGER =
  "border border-danger bg-danger text-background disabled:opacity-50";

const BANNER_TONES = {
  danger: "border-danger bg-danger-bg text-danger",
  success: "border-success bg-success-bg text-success",
  muted: "border-border-strong text-muted",
} as const;

// The full-width notice above a form: an error to fix, a confirmation, or a
// plain aside.
export function Banner({
  tone = "danger",
  className = "",
  children,
}: {
  tone?: keyof typeof BANNER_TONES;
  className?: string;
  children: ReactNode;
}) {
  return (
    <p className={`border px-3 py-2 text-sm ${BANNER_TONES[tone]} ${className}`}>
      {children}
    </p>
  );
}

// The title-and-subtitle every page opens with.
export function PageHeading({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div>
      <h1 className="text-2xl font-reading">{title}</h1>
      {children && <p className="mt-1 text-sm text-muted">{children}</p>}
    </div>
  );
}

// A labelled text input. The id is the name — every field here is addressed
// by its form key anyway, and tying them together removes the chance of a
// label pointing at nothing.
export function TextField({
  name,
  label,
  className,
  ...input
}: {
  name: string;
  label: string;
  // Styles the labelled column, not the input — the input's own look is
  // fixed, which is the point of the component.
  className?: string;
} & Omit<ComponentProps<"input">, "id" | "name" | "className">) {
  return (
    <div className={className}>
      <label htmlFor={name} className={LABEL}>
        {label}
      </label>
      <input id={name} name={name} className={`mt-1 ${FIELD}`} {...input} />
    </div>
  );
}

// Sign-up, onboarding and the account page all open with this same row.
export function NameFields({
  firstName = "",
  lastName = "",
}: {
  firstName?: string;
  lastName?: string;
}) {
  return (
    <div className="flex gap-4">
      <TextField
        name="firstName"
        label="First name"
        type="text"
        required
        defaultValue={firstName}
        className="flex-1"
      />
      <TextField
        name="lastName"
        label="Last name"
        type="text"
        required
        defaultValue={lastName}
        className="flex-1"
      />
    </div>
  );
}
