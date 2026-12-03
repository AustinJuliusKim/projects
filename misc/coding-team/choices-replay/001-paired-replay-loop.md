# 001 — Paired replay loop (choices-webapp)

Plan: `apps/choices-webapp/docs/ux-replay-overhaul.md` (read first). Vault: `/home/user/obsidianvault/30-projects/Choices Webapp.md`.
Area: `apps/choices-webapp/{backend,frontend}`. Tests: `node --test` only. React 19.

## Goal
Make starting the next game inside an existing pairing the most obvious thing in the app.

## Backend (unflagged — only loosens a restriction)
- `handler.mjs` `doRematch`: remove the `nextStarter` gate and the premium-bypass user read. Either seat may rematch once the game is complete. Keep `GAME_IN_PROGRESS`, version lock, actionId replay. Starter's partner still cuts first; `nextStarter` keeps being written.
- Push body says "picked 4 fresh ones" — make it count-agnostic.
- Extend the `rematch` event `source` enum (`events.mjs`) with `repeat` (started from last game's choices) — keep existing values; bump nothing unless the file's own versioning rules require it; update `docs/event-lake.md`.
- Public state must expose when the current game completed (check `publicState` / `game.mjs`; add a `completedAt` epoch-ms if absent, set on completion; old pairings without it are treated as stale).
- Update `handler.test.mjs`: the guest/free out-of-turn 409 tests become 200; keep a test that rematch on an active game is 409.
- Clean up now-dead comments (`api.js` auth-header note, README/docs mentions of the perk). Keep sending the auth header if anything else relies on it.

## Frontend (behind new flag `release_replay_loop`, default false; follow how `release_onboarding` is wired in `lib/flagsCore.mjs`, `lib/flags.jsx`, backend `flags.mjs`). Flag off = today's UI unchanged.
1. **Winner screen**: a primary "Play again" button for BOTH players, placed directly under the "Get {winner}" heading, above the delivery buttons, visible immediately (no 850ms stagger). Remove the "Waiting for player X to start…" banner and the premium out-of-turn upsell line. "Share the reveal" stays where it is as a secondary.
2. **Play-again hub** (evolve `NewGameScreen.jsx`): shown when the user taps Play again, OR automatically when the app loads/returns to a complete game whose `completedAt` is > 3 hours old (or missing). Contents, top to bottom:
   - Heading "Play again"; one compact muted line: "Last time: {winner}" (+ streak if `useMe` already has it cached — no new API call for guests).
   - Choice inputs prefilled with last game's choices MINUS the winner, plus one empty, visually highlighted, focused-on-desktop slot for the replacement (so the count matches last game). All editable/removable under the existing 3–8 rules.
   - "Usual suspects" chips: top pair-history entries (reuse `getPairHistory` + the scoring in `features/game/suggest.js`; export a small pure ranker rather than duplicating), excluding labels already in the form; tapping a chip fills the first empty slot (or appends if < 8). Max ~6 chips. Hidden when history is empty.
   - Fill my 4 unchanged. Primary submit "Start game". "Clear all" stays.
   - "Back to results" link only when arrived by tap (not on stale auto-open, where it reads "See last result").
   - Submit sends `source: "repeat"` when the prefill was used unmodified-or-edited and not Fill-my-4 (fill4 wins if used). Check how `choiceSource` validates.
   - If the partner starts a game while I'm on the hub, polling flips me to the board (existing behavior) — keep it, and don't lose that silently: fine to just switch.
3. **Label collision / Leave**: in-pairing action is always "Play again". Remove "Leave / switch player" from the play footer; add a "Leave this pairing" row in `SettingsView.jsx` (only when an identity exists) with a confirm step explaining a new code will be needed. Keep the bumped/error-screen leave buttons.
4. **Dead-end shortcuts**: History "+" FAB and anything labelled new game: when an identity exists and the game is complete, land on the hub (e.g. `#/?new=1` or equivalent handled in PlayView — pick the simplest mechanism consistent with the identity-driven routing comment in `main.jsx`). When a game is active it just goes to the board.
5. Don't add emoji to new UI (a follow-up brief replaces emoji with Lucide icons). Text-only buttons for new elements.
6. Styling: use existing tokens/classes in `styles.css`; no hard-coded colors. Respect bottom-nav clearance and reduced motion.

## Tests
Pure logic only (frontend runner is `node --test src/lib/*.test.mjs`): put prefill (choices minus winner + empty slot), staleness check, and chip ranking/exclusion in a pure `.mjs` under `src/lib/` with tests. Backend tests as above.

## Validation
`npm ci && npm test` in backend; `npm ci && npm test && npm run build` in frontend. Then drive the built app in headless Chromium (Playwright is preinstalled globally; do not install it) only if you can stub the API cheaply; otherwise say it was not browser-verified.

## Out of scope
Deploys, emoji/icon swap, Landing/create/join redesign, new premium perks. Do not commit.
