// Native-shell detection + canonical web origin, in one import point.
// @capacitor/core is web-safe: isNativePlatform() is false in browsers.
import { Capacitor } from "@capacitor/core";
import { detectAndroidApp } from "@/lib/androidApp.mjs";

export const isNative = Capacitor.isNativePlatform();

// The Google Play app is this website in Chrome, so everything web still
// applies there (sign-in, web push, sharing) except paying outside the store.
export const isAndroidApp =
  !isNative &&
  detectAndroidApp({
    search: window.location.search,
    referrer: document.referrer,
    storage: () => window.sessionStorage,
  });

// Store rules: no outside payment, tips or upsell to something unbuyable.
export const isStoreApp = isNative || isAndroidApp;

// "web" | "ios" | "android": tags each move so games can be counted by app.
export const APP = isAndroidApp ? "android" : Capacitor.getPlatform();

// Links shared OUT of the app must always point at the web app — inside the
// Capacitor shell window.location.origin is capacitor://localhost, which is
// meaningless to recipients.
export const WEB_ORIGIN =
  import.meta.env.VITE_WEB_ORIGIN || "https://choices.austinjuliuskim.com";
