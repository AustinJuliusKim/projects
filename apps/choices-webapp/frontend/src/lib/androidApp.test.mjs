import { test } from "node:test";
import assert from "node:assert/strict";
import { detectAndroidApp } from "./androidApp.mjs";

function tab() {
  const data = new Map();
  const store = {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
  };
  return (page = {}) =>
    detectAndroidApp({ search: "", referrer: "", storage: () => store, ...page });
}

test("an ordinary browser tab is never the Android app", () => {
  const visit = tab();
  assert.equal(visit(), false);
  assert.equal(visit({ search: "?app=ios", referrer: "https://google.com/" }), false);
  assert.equal(visit({ referrer: "android-app://com.google.android.gm/" }), false);
  assert.equal(visit(), false);
});

test("the Android app is remembered through sign-in, for that tab only", () => {
  for (const first of [
    { search: "?app=android" },
    { referrer: "android-app://com.austinjuliuskim.choices/" },
  ]) {
    const visit = tab();
    assert.equal(visit(first), true);
    assert.equal(visit({ search: "?code=abc", referrer: "https://accounts.google.com/" }), true);
    assert.equal(tab()(), false);
  }
});

test("blocked storage still detects the first page", () => {
  const storage = () => {
    throw new Error("blocked");
  };
  assert.equal(detectAndroidApp({ search: "?app=android", referrer: "", storage }), true);
  assert.equal(detectAndroidApp({ search: "", referrer: "", storage }), false);
});
