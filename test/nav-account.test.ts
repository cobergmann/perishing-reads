import { test } from "node:test";
import assert from "node:assert/strict";
import { accountState, type ResolvedAccount } from "@/lib/nav-account";

// The header is mounted once and stays mounted across signing in and signing
// out — both are server actions that end in a client-side redirect, so the
// layout never unmounts. That means the id underneath it moves while answers
// fetched for the previous id are still sitting in state, and the rule for
// what to do with those answers is the whole of this file.

const ALICE = "user-alice";
const BOB = "user-bob";

function resolved(userId: string, name: string | null): ResolvedAccount {
  return {
    userId,
    identity: name
      ? {
          email: `${name}@example.com`,
          username: name,
          firstName: null,
          lastName: null,
        }
      : null,
    ended: false,
  };
}

test("says nothing until the browser has answered", () => {
  assert.deepEqual(accountState(undefined, null), { status: "unknown" });
});

test("no account is signed out", () => {
  assert.deepEqual(accountState(null, null), { status: "signedOut" });
});

test("an id with no identity yet is still signed in", () => {
  // The nav links are the same for every account, so they can go up before a
  // name has arrived to put in the avatar.
  assert.deepEqual(accountState(ALICE, null), {
    status: "signedIn",
    userId: ALICE,
    identity: null,
  });
});

test("a signed-in id outranks the previous account's ended answer", () => {
  // The case from the bug: the header resolved "nobody" on the sign-in page,
  // then an account signed in without the component remounting. The old
  // answer must not keep the Sign in link up over a signed-in library.
  const ended: ResolvedAccount = { userId: ALICE, identity: null, ended: true };

  assert.deepEqual(accountState(ALICE, ended), { status: "signedOut" });
  assert.deepEqual(accountState(BOB, ended), {
    status: "signedIn",
    userId: BOB,
    identity: null,
  });
});

test("one account never wears another's name", () => {
  const alice = resolved(ALICE, "alice");

  assert.deepEqual(accountState(ALICE, alice), {
    status: "signedIn",
    userId: ALICE,
    identity: alice.identity,
  });
  // Bob signed in on the same device. Until his own identity lands the avatar
  // waits rather than showing Alice's initials.
  assert.deepEqual(accountState(BOB, alice), {
    status: "signedIn",
    userId: BOB,
    identity: null,
  });
});

test("signing out drops the identity that was showing", () => {
  assert.deepEqual(accountState(null, resolved(ALICE, "alice")), {
    status: "signedOut",
  });
});
