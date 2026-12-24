// Pure sign-in decisions (availability, provider, native callback parsing).

// The native shell needs its own registered redirect (a custom URL scheme);
// without one it stays signed-out, as before.
export function authAvailable({ domain, clientId, nativeRedirect, isNative }) {
  if (!domain || !clientId) return false;
  return !isNative || Boolean(nativeRedirect);
}

// Allow-list, so a click event passed straight to signIn() can't become the
// identity_provider.
export function providerFor(provider) {
  return provider === "SignInWithApple" ? "SignInWithApple" : "Google";
}

// Null when the URL isn't our redirect. Compared as text: URL parsing of
// custom schemes differs between engines.
export function parseCallback(url, redirect) {
  if (!url || !redirect) return null;
  const [beforeHash] = String(url).split("#");
  const [base, query = ""] = beforeHash.split("?");
  const strip = (s) => s.replace(/\/+$/, "");
  if (strip(base).toLowerCase() !== strip(redirect).toLowerCase()) return null;
  const params = new URLSearchParams(query);
  return {
    code: params.get("code"),
    state: params.get("state"),
    error: params.get("error"),
  };
}
