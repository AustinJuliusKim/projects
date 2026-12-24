import { test } from "node:test";
import assert from "node:assert/strict";
import { authAvailable, providerFor, parseCallback } from "./authCore.mjs";

const REDIRECT = "com.austinjuliuskim.choices://auth";

test("auth needs domain and client id, plus a redirect on native", () => {
  const base = { domain: "d", clientId: "c", nativeRedirect: "", isNative: false };
  assert.equal(authAvailable(base), true);
  assert.equal(authAvailable({ ...base, clientId: "" }), false);
  assert.equal(authAvailable({ ...base, domain: "" }), false);
  assert.equal(authAvailable({ ...base, isNative: true }), false);
  assert.equal(authAvailable({ ...base, isNative: true, nativeRedirect: REDIRECT }), true);
});

test("providerFor ignores anything but Apple", () => {
  assert.equal(providerFor("SignInWithApple"), "SignInWithApple");
  assert.equal(providerFor(undefined), "Google");
  assert.equal(providerFor({ type: "click" }), "Google");
});

test("parseCallback reads code and state from the redirect only", () => {
  assert.deepEqual(parseCallback(`${REDIRECT}?code=abc&state=s1`, REDIRECT), {
    code: "abc",
    state: "s1",
    error: null,
  });
  assert.equal(parseCallback(`${REDIRECT}/?code=a&state=b#`, REDIRECT).state, "b");
  assert.equal(parseCallback(REDIRECT, REDIRECT).code, null); // logout return
  assert.equal(parseCallback(`${REDIRECT}?error=access_denied`, REDIRECT).error, "access_denied");
  assert.equal(parseCallback("com.austinjuliuskim.choices://other?code=a", REDIRECT), null);
  assert.equal(parseCallback("https://example.com/?code=a", REDIRECT), null);
  assert.equal(parseCallback(`${REDIRECT}?code=a`, ""), null);
});
