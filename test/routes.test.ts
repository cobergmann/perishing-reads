import { test } from "node:test";
import assert from "node:assert/strict";
import { hasBottomNav, isPublicRoute } from "@/lib/routes";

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
  for (const path of [
    "/",
    "/add",
    "/highlights",
    "/account",
  ]) {
    assert.equal(hasBottomNav(path), true, path);
  }
});

test("no tab bar where there is no session to navigate with", () => {
  assert.equal(hasBottomNav("/login"), false);
  assert.equal(hasBottomNav("/signup"), false);
  assert.equal(hasBottomNav("/auth/callback"), false);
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
test("an article has no tab bar, but is still behind a session", () => {
  assert.equal(hasBottomNav("/items/abc123"), false);
  assert.equal(isPublicRoute("/items/abc123"), false);
});
