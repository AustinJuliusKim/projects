// Pure feature-flag resolution (§10c client side) — React-free so it unit
// tests under node:test. Defaults mirror the PUBLIC flags in
// backend/flags.mjs FLAG_DEFS; keep in sync when public flags change.
export const CLIENT_FLAG_DEFAULTS = Object.freeze({
  release_reveal_card: true,
  release_realtime_subscribe: false,
  release_polling_demoted: false,
  release_onboarding: false,
  release_replay_loop: false,
  release_ux_pass: false,
  release_launch_price: false,
});

// State shape: { flags: {name: bool}, hydrated: bool }.
export function initialFlagsState() {
  return { flags: { ...CLIENT_FLAG_DEFAULTS }, hydrated: false };
}

// Merge a getFlags response over the defaults. Unknown server flags are
// carried (forward compat); a malformed payload leaves defaults untouched.
export function hydrateFlagsState(state, fetched) {
  if (!fetched || typeof fetched !== "object" || Array.isArray(fetched)) {
    return { ...state, hydrated: true };
  }
  const flags = { ...state.flags };
  for (const [name, value] of Object.entries(fetched)) {
    if (typeof value === "boolean") flags[name] = value;
  }
  return { flags, hydrated: true };
}

// The App Store page to offer iPhone players, or null while there isn't one.
export function appStoreUrl(res) {
  const url = res?.iosAppUrl;
  return typeof url === "string" && url.startsWith("https://apps.apple.com/") ? url : null;
}

const DOTTED_VERSION = /^\d+(\.\d+)*$/;

// Is `current` older than `min`? Compared number by number (1.10 > 1.9), with
// missing segments as 0. Anything unparsable is false: never lock a player out
// on bad data.
export function updateRequired(current, min) {
  if (![current, min].every((v) => typeof v === "string" && DOTTED_VERSION.test(v))) {
    return false;
  }
  const a = current.split(".").map(Number);
  const b = min.split(".").map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff) return diff < 0;
  }
  return false;
}

// The update screen's props when the installed app is below the server's
// minimum, else null. Every failure lets the player in.
export async function requiredUpdate(ios, getVersion) {
  if (!ios?.minVersion) return null;
  try {
    if (!updateRequired(await getVersion(), ios.minVersion)) return null;
  } catch {
    return null;
  }
  return { storeUrl: ios.storeUrl ?? null };
}

// Effective value: server-hydrated when known, caller fallback, then the
// built-in default, then false. Never throws.
export function resolveFlag(state, name, fallback) {
  if (state?.flags && name in state.flags) return state.flags[name];
  if (typeof fallback === "boolean") return fallback;
  return CLIENT_FLAG_DEFAULTS[name] ?? false;
}
