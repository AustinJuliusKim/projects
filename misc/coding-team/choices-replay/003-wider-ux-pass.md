# 003 — Wider UX pass: join, create, naming, clean-ups (choices-webapp)

Plan: `apps/choices-webapp/docs/ux-replay-overhaul.md`. Builds on HEAD of `claude/funny-noether-ivped4` (replay loop behind `release_replay_loop`, Lucide icons). Design rules: `/home/user/obsidianvault/30-projects/Studio Design Constitution.md` (read it: invitee must hit no wall; teasing never mean; emoji sparingly).
Area: `apps/choices-webapp/{frontend,backend}`. `node --test` only. No new emoji; use `lucide-react` per-icon imports.

## Flagging
New public flag `release_ux_pass` (default false), wired exactly like `release_replay_loop` (frontend `lib/flagsCore.mjs`, backend `flags.mjs`). Items marked [flag] are behind it; flag off = current behaviour. Items marked [always] ship unflagged.

## A. Join — guest by default [flag]
`JoinView.jsx`: after a code is known (typed, or prefilled from an invite link) show ONE primary button "Join game" that claims seat B, plus a small secondary text link "I created this game" that claims seat A. Invite links (prefill) land directly on that screen. Keep the code shown with a "Change code" affordance, error handling (INVALID_CODE returns to code entry), and the existing funnel beacons unchanged. If claiming B fails because of a seat problem, surface the server message as today.

## B. Create — straight to the board [flag]
`CreatePairingView.jsx`: on submit, create the pairing then immediately claim seat A, save identity, enable push, call onReady — no "Game created" interstitial, no tip jar / Premium tease on this path (drop the premiumInterest plumbing on the flagged path). If claimSeat fails after createPairing succeeded, do not lose the pairing: show the error with a retry that re-attempts the claim with the same code. The board's `PinnedInvite` (GameCode.jsx) is then the invite surface: under the flag make "Share invite" the primary-styled button and the waiting copy "Share this code with your partner to begin." Try to open the share sheet once automatically right after landing (only if `navigator.share`/native share exists; wrap in try/catch; never block or error if the browser refuses for lack of a user gesture; never re-open on reload — guard per pairing in sessionStorage).

## C. "You" and "your partner" [flag for UI, always for push]
Replace Player A/B wording in UI copy under the flag: "Waiting on your partner to cut…", hub subtitle "Your partner cuts first." etc.; remove the "You are Player {role}" footer line (keep the footer only if something else remains in it). Grep all of `frontend/src` for `Player`/`player {` /"opponent" and convert ("opponent" → "partner"). Flag-off replay-loop-off strings stay as they are. Backend push notification bodies (`handler.mjs` pushTo calls) switch to "Your partner …" unconditionally; update tests that assert the text. Check onboarding steps copy for Host/Guest/Player wording and align under the flag.

## D. Game code moves to Settings [flag]
When both players have joined, do not render `GameCodeLine` on the board / winner screen. `SettingsView.jsx` gains a "Pairing" group (identity present): row showing the game code with tap-to-copy (reuse the copy hook from GameCode.jsx — export it), and, when `release_replay_loop` is also on, the existing "Leave this pairing" row lives in that same group. Fix the leave-confirm copy to be accurate: "This device will leave the pairing. You can rejoin with the game code, or start a new one."

## E. Label the bottom nav [always]
`BottomNav.jsx`: small visible text label under each icon (Home, History, Premium, Settings); keep aria semantics sane (label text visible, no duplicate aria-label announcement), keep the streak badge, keep `ICONS` export for onboarding. Adjust CSS so the pill still fits at 320px width and content clearance (`.container` bottom padding) still clears it.

## F. One choice form [always, pure refactor + small visual]
Extract the duplicated choice-list form (rows of `ChoiceInput` + remove buttons + "Add a choice" + Clear all + submit, MIN/MAX constants) from `CreatePairingView.jsx` and `NewGameScreen.jsx` into one component (e.g. `features/game/ChoiceForm.jsx`) used by both, including hub-mode extras via props/children. Replace the bare "–" remove mark with a Lucide icon button (e.g. `X` or `Minus` in the existing `.choice-remove` style, ≥44px hit target, aria-label kept); "+ Add a choice" gets the `Plus` icon via the Button icon prop. Behaviour identical otherwise.

## G. One install hint [flag]
`IosInstallHint` currently renders on Landing, Create, Join (twice) and PlayView has its own inline iOS hint. Under the flag: render a single dismissible hint on the board only (PlayView), same eligibility as today (iOS Safari, not standalone); dismissal persisted in localStorage. Remove the others under the flag.

## Tests
Backend: update push-text assertions. Frontend: pure helpers only if you add logic worth testing. 

## Validation
backend `npm test`; frontend `npm test && npm run build`. Then browser-check with the stub harness in the scratchpad: `/tmp/claude-0/-home-user-projects/ef85a48d-56b7-5d5a-82f5-359eb2a5d1f6/scratchpad/shots.mjs` (build with `VITE_API_URL=http://stub.test/api npx vite build --outDir <scratchpad>/dist3`; extend a COPY of the script to return both flags and to stub createPairing/claimSeat). Check at 390px and 320px wide: join (flag on, with and without `#/join?code=ABC`), create → board with pinned invite, board copy, settings pairing group, bottom nav labels, and flag-off for join/create. Look at the screenshots yourself and fix visual problems. Report what you did and did not verify.

## Out of scope
Deploys, History/Premium redesign, nicknames, backend seat auto-assignment. Do not commit. Do not edit the vault.
