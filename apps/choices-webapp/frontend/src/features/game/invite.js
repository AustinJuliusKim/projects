import { isNative, WEB_ORIGIN } from "@/lib/platform.js";

// Invite plumbing shared by the create screen and the in-game pinned code
// (re-share after the host has taken their seat).

export function joinLink(code) {
  // Inside the native shell the location origin is capacitor://localhost —
  // recipients need the web app. The /j/ path serves an OG preview card to
  // crawlers and instantly redirects humans into the join flow.
  const base = isNative
    ? `${WEB_ORIGIN}/`
    : `${window.location.origin}${window.location.pathname}`;
  return `${base}j/${encodeURIComponent(code)}`;
}

export async function shareInvite(code) {
  const text = `You've got Choices 😏 Enter code ${code} and cut wisely.`;
  const shareData = { title: "Choices", text, url: joinLink(code) };
  if (isNative) {
    const { Share } = await import("@capacitor/share");
    try {
      await Share.share(shareData);
    } catch {
      /* sheet dismissed */
    }
    return;
  }
  if (navigator.share) {
    try {
      await navigator.share(shareData);
      return;
    } catch {
      /* cancelled -> fall through */
    }
  }
  await navigator.clipboard.writeText(`${text}\n${joinLink(code)}`);
  alert("Invite copied to clipboard!");
}

// release_ux_pass: after create, open the share sheet once on landing.
// Create stores a per-pairing marker; PinnedInvite consumes it (removes it
// before sharing), so a reload or a later visit never re-opens the sheet.
// Share-sheet only: no clipboard/alert fallback, and any refusal (no user
// gesture, no native share) is swallowed.
const autoShareKey = (pairingId) => `choices:autoshare:${pairingId}`;

export function armAutoShare(pairingId) {
  try {
    sessionStorage.setItem(autoShareKey(pairingId), "1");
  } catch {
    /* private mode: just no auto-share */
  }
}

export async function autoShareInvite(pairingId, code) {
  try {
    const key = autoShareKey(pairingId);
    if (sessionStorage.getItem(key) !== "1") return;
    sessionStorage.removeItem(key);
    const text = `You've got Choices 😏 Enter code ${code} and cut wisely.`;
    const shareData = { title: "Choices", text, url: joinLink(code) };
    if (isNative) {
      const { Share } = await import("@capacitor/share");
      await Share.share(shareData);
    } else if (navigator.share) {
      await navigator.share(shareData);
    }
  } catch {
    /* refused or dismissed — the Share invite button is right there */
  }
}
