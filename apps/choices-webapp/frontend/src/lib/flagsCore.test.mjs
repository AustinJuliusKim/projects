import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CLIENT_FLAG_DEFAULTS,
  initialFlagsState,
  hydrateFlagsState,
  resolveFlag,
  updateRequired,
  requiredUpdate,
  appStoreUrl,
} from "./flagsCore.mjs";

test("initial state serves defaults, unhydrated", () => {
  const s = initialFlagsState();
  assert.equal(s.hydrated, false);
  assert.equal(resolveFlag(s, "release_reveal_card"), true);
  assert.equal(resolveFlag(s, "release_realtime_subscribe"), false);
});

test("hydrate merges server values over defaults and keeps unknowns", () => {
  const s = hydrateFlagsState(initialFlagsState(), {
    release_reveal_card: false,
    exp_new_thing: true,
    bogus: "not-a-bool",
  });
  assert.equal(s.hydrated, true);
  assert.equal(resolveFlag(s, "release_reveal_card"), false);
  assert.equal(resolveFlag(s, "exp_new_thing"), true);
  assert.equal(resolveFlag(s, "bogus", false), false); // non-bool ignored
});

test("malformed payloads leave defaults intact but mark hydrated", () => {
  for (const bad of [null, undefined, [1], "x"]) {
    const s = hydrateFlagsState(initialFlagsState(), bad);
    assert.equal(s.hydrated, true);
    assert.deepEqual(s.flags, { ...CLIENT_FLAG_DEFAULTS });
  }
});

test("resolveFlag fallback order: state > caller fallback > default > false", () => {
  const s = initialFlagsState();
  assert.equal(resolveFlag(s, "unknown_flag", true), true); // caller fallback
  assert.equal(resolveFlag(s, "unknown_flag"), false); // no fallback, no default
  assert.equal(resolveFlag(null, "release_reveal_card"), true); // built-in default
  assert.equal(resolveFlag(null, "nope"), false);
});

test("updateRequired compares versions number by number", () => {
  for (const [current, min] of [["1.0", "1.1"], ["1.9", "1.10"], ["1", "1.0.1"], ["1.9.9", "2"]]) {
    assert.equal(updateRequired(current, min), true, `${current} < ${min}`);
  }
  for (const [current, min] of [["1.10", "1.9"], ["1.0", "1"], ["1", "1.0.0"], ["2.0", "1.9"]]) {
    assert.equal(updateRequired(current, min), false, `${current} >= ${min}`);
  }
});

test("updateRequired is false for anything unparsable", () => {
  for (const bad of [undefined, null, "", "1.0b", "v2", "1..0", "2.", " 2", 2]) {
    assert.equal(updateRequired(bad, "9"), false);
    assert.equal(updateRequired("1.0", bad), false);
  }
});

test("requiredUpdate lets the player in unless the install is provably old", async () => {
  const ios = { minVersion: "1.1", storeUrl: "https://apps.apple.com/app/id1" };
  const version = (v) => async () => v;
  assert.deepEqual(await requiredUpdate(ios, version("1.0")), { storeUrl: ios.storeUrl });
  assert.deepEqual(await requiredUpdate({ minVersion: "1.1" }, version("1.0")), { storeUrl: null });
  assert.equal(await requiredUpdate(ios, version("1.1")), null);
  assert.equal(await requiredUpdate(undefined, version("1.0")), null);
  assert.equal(
    await requiredUpdate(ios, async () => {
      throw new Error("no plugin");
    }),
    null
  );
});

test("appStoreUrl accepts only an App Store page", () => {
  const url = "https://apps.apple.com/app/id1";
  assert.equal(appStoreUrl({ iosAppUrl: url }), url);
  for (const res of [undefined, {}, { iosAppUrl: null }, { iosAppUrl: "https://apps.apple.com.evil.test/" }]) {
    assert.equal(appStoreUrl(res), null);
  }
});
