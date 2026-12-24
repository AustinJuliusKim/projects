// Detects the Google Play app (../../../android), which shows this website in
// Chrome. Capacitor can't see it, so without this it looks like a browser.
const PACKAGE = "com.austinjuliuskim.choices";
const KEY = "choices:android-app";

// True on the app's first page (it opens /?app=android), then for the rest of
// that tab: sign-in leaves the site and comes back without either sign.
// sessionStorage, because localStorage is shared with the player's browser.
export function detectAndroidApp({ search, referrer, storage }) {
  const arrived =
    new URLSearchParams(search).get("app") === "android" ||
    referrer.startsWith(`android-app://${PACKAGE}`);
  try {
    if (arrived) storage().setItem(KEY, "1");
    return arrived || storage().getItem(KEY) === "1";
  } catch {
    return arrived;
  }
}
