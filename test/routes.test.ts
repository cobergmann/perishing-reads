import { test } from "node:test";
import assert from "node:assert/strict";
import {
  authCounterpart,
  bottomNavOpen,
  hasBottomNav,
  isPublicRoute,
} from "@/lib/routes";

// --- who a path renders for ----------------------------------------------

test("the sign-in flow is the public part of the app", () => {
  assert.equal(isPublicRoute("/login"), true);
  assert.equal(isPublicRoute("/signup"), true);
  assert.equal(isPublicRoute("/auth/callback"), true);
});

test("everything a reader keeps is behind a session", () => {
  assert.equal(isPublicRoute("/"), false);
  assert.equal(isPublicRoute("/highlights"), false);
  assert.equal(isPublicRoute("/add"), false);
  assert.equal(isPublicRoute("/account"), false);
  assert.equal(isPublicRoute("/items/abc123"), false);
});

// --- where the bottom tab bar belongs ------------------------------------

test("the tab bar is on every page a signed-in reader can reach", () => {
  for (const path of ["/", "/add", "/highlights", "/account"]) {
    assert.equal(hasBottomNav(path), true, path);
    assert.equal(bottomNavOpen(path), true, path);
  }
});

test("no tab bar where there is no session to navigate with", () => {
  for (const path of ["/login", "/signup", "/auth/callback"]) {
    assert.equal(hasBottomNav(path), false, path);
    assert.equal(bottomNavOpen(path), false, path);
  }
});

// Precached at build time and served to anybody, signed in or not — it is
// excluded from the proxy's matcher, so unlike every other path inside the
// app it proves nothing about a session.
test("the offline page proves nothing about a session, so it gets no tabs", () => {
  assert.equal(hasBottomNav("/offline"), false);
});

// The proxy bounces every other path back to onboarding until a profile
// exists, so tabs there would be three ways of arriving where you already are.
test("onboarding has nowhere to go but onboarding", () => {
  assert.equal(hasBottomNav("/onboarding"), false);
});

// Reading gives up its navigation on purpose — the header carries the one way
// out instead, so the article keeps the bottom of a short screen.
test("an article keeps the bar mounted, but slid out of the way", () => {
  // It belongs to the route — that is what keeps it in the page with both
  // ends of the transition to animate between — but it is not showing.
  assert.equal(hasBottomNav("/items/abc123"), true);
  assert.equal(bottomNavOpen("/items/abc123"), false);
  assert.equal(isPublicRoute("/items/abc123"), false);
});

// Nothing to slide out of the way on a path the bar never belonged to, so
// neither answer may claim it is merely hidden there.
test("where the bar has no place, it is absent rather than tucked away", () => {
  for (const path of ["/login", "/offline", "/onboarding"]) {
    assert.equal(hasBottomNav(path), false, path);
    assert.equal(bottomNavOpen(path), false, path);
  }
});

// --- what the header offers on the way in --------------------------------

// The button in the corner is the page you are not on. Offering "Sign in" on
// the sign-in page is a button that does nothing.
test("each half of the sign-in flow points at the other", () => {
  assert.deepEqual(authCounterpart("/signup"), { href: "/login", label: "Sign in" });
  assert.deepEqual(authCounterpart("/login"), { href: "/signup", label: "Sign up" });
});

// Somebody with no session is sent to /signup, so that page is where most
// people meet the app — and the reader who already has an account needs the
// way across to be visible from there.
test("sign-in is the default offer everywhere else in the public flow", () => {
  assert.deepEqual(authCounterpart("/auth/callback"), {
    href: "/login",
    label: "Sign in",
  });
});
