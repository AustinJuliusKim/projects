// Pure logic for the paired replay loop (release_replay_loop) — React-free so
// it unit tests under node:test.
import { normalizeText, rankPairEntries } from "../features/game/suggest.js";

// Mirror of backend game.mjs MIN_CHOICES/MAX_CHOICES.
export const MAX_CHOICES = 8;
export const MAX_CHIPS = 6;
// A finished game older than this opens on the play-again hub on return.
export const STALE_MS = 3 * 60 * 60 * 1000;

// Missing/invalid completedAt (games finished before the field existed) is
// treated as stale.
export function isStaleCompletion(completedAt, now = Date.now()) {
  if (typeof completedAt !== "number" || !Number.isFinite(completedAt)) return true;
  return now - completedAt > STALE_MS;
}

// sessionStorage key remembering that the user dismissed the auto-opened hub
// ("See last result") for this pairing + game, so it doesn't reopen this session.
export function hubDismissKey(pairingId, gameNumber) {
  return `choices.hubDismissed.${pairingId}.${gameNumber}`;
}

// Last game's choices minus the winner, plus one empty slot for the
// replacement — so the count matches last game. Returns { choices,
// emptyIndex }. A bad winnerIndex keeps every choice and still appends the
// empty slot (capped at MAX_CHOICES).
export function prefillChoices(lastChoices, winnerIndex) {
  const kept = (lastChoices ?? []).filter((_, i) => i !== winnerIndex);
  const choices = kept.length < MAX_CHOICES ? [...kept, ""] : kept.slice(0, MAX_CHOICES);
  const emptyIndex = choices.lastIndexOf("");
  return { choices, emptyIndex };
}

// Usual-suspects chips: top pair-history entries not already in the form.
export function usualSuspects(pairEntries, formChoices, { now = Date.now(), limit = MAX_CHIPS } = {}) {
  const exclude = new Set((formChoices ?? []).map(normalizeText).filter(Boolean));
  return rankPairEntries(pairEntries, { exclude, limit, now });
}

// Tapping a chip: fill the first empty slot, else append (< MAX_CHOICES),
// else no-op. Returns a new array.
export function applyChip(choices, label) {
  const i = choices.findIndex((c) => !c.trim());
  if (i >= 0) return choices.map((c, j) => (j === i ? label : c));
  if (choices.length < MAX_CHOICES) return [...choices, label];
  return choices;
}

// Provenance for the rematch event: Fill-my-4 wins; otherwise "repeat" when
// the form was seeded from last game's choices and not wiped with Clear all;
// otherwise undefined (server records "manual").
export function rematchSource({ filled, seeded }) {
  if (filled) return "fill4";
  if (seeded) return "repeat";
  return undefined;
}
