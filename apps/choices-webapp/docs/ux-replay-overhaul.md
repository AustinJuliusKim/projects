# Choices UX overhaul — replayability when paired

Status: **Phases 1–2 built and reviewed on `claude/funny-noether-ivped4`, not deployed** (started 2026-12-03). Living doc; updated as decisions land.
PRs: AustinJuliusKim/projects#119, AustinJuliusKim/ObsidianVault#62.
Vault notes consulted: `Choices Webapp.md`, `Choices Growth Plan.md` (ObsidianVault@f761c10).

## Problem

Christine keeps ending up starting fresh games instead of replaying inside the
existing pairing, and the "Start a new game" action is not obvious. What she
taps has not been observed directly.

## Diagnosis (from the code as of main@775664b)

1. **Half the time the button does not exist.** `WinnerFace` renders
   "🔄 Start a new game" only when `iCanRematch` (`nextStarter === role`, or
   premium). The other player gets a grey "Waiting for player X…" banner under
   the card plus a Premium upsell. Starters alternate, so each player is
   locked out of every second game.
2. **When it does exist, it is buried.** It sits at the bottom of the winner
   card, after the heading, four delivery buttons and a two-line disclosure,
   sharing a row with "Share the reveal", and fades in last (850 ms).
3. **The only always-visible action is the wrong one.** "Leave / switch
   player" in the footer clears the identity and drops to Landing, whose
   primary button is also labelled "➕ Start a new game" — that one creates a
   brand-new pairing with a new code. Two different actions, one label.
4. **Dead-end shortcuts.** The History "+" (aria "New game") and the Home tab
   both link to `#/`, which shows the finished game's winner card, not a new
   game.
5. **Stale return.** Reopening the app the next day shows yesterday's
   "Dinner's decided 🏆" card; the next game is one or two screens away, if
   reachable at all (see 1).

Likely story: Christine opens the app, sees an old winner and no start
button, taps Leave, and starts a new pairing from Landing.

## Decisions (Austin, 2026-12-03)

| # | Decision |
|---|----------|
| D1 | **Either player can start the next game at any time.** The non-starter cuts first. This retires the Premium "start out of turn" perk (vault, 2026-07-14) — a replacement perk is an open question. |
| D2 | **Same choices again, minus the winner**, with an obvious slot to add a new choice in its place. |
| D3 | **Usual-suspects chips** from pair history (`getPairHistory`, ranked by `suggest.js`). |
| D4 | **Fresh-start on return**: a game finished a while ago opens on a "ready for the next one?" state, not the old winner card. |
| D5 | **Sticky Start button**: new game is the primary action on the winner screen. |
| D6 | **Scope: full app pass**, delivered as several PRs. |
| D7 | **No replacement Premium perk for now.** Premium keeps unlimited Fill my 4, Places suggestions and streaks; out-of-turn copy is removed. |
| D8 | **Stale threshold: 3 hours** after a game completes. |
| D9 | **Paired Home is a play-again hub**: Play again, last game's choices ready to reuse, usual-suspects chips, compact last-winner/streak line. The board replaces it while a game is live. |
| D10 | **Phase 1 ships behind `release_replay_loop`** (default off). The backend rule change ships unflagged. |
| D11 | **Replace UI emoji with Lucide icons** (`lucide-react`, ISC, per-icon tree-shaken imports; same Feather lineage as the existing bottom-nav SVGs). Emoji stay in push notification text. |

## Plan

### Phase 1 — the paired replay loop (first PR)
- Backend: drop the `nextStarter` gate in `doRematch` (keep the
  game-must-be-complete check and the version-lock race handling); remove the
  premium bypass read. `nextStarter` stays in state for cut order only.
- Winner screen: primary "Play again" button pinned above the delivery links
  for both players; remove the waiting banner and the out-of-turn upsell.
- New-game screen: opens prefilled with last game's choices minus the winner,
  an empty highlighted slot for the replacement, usual-suspects chips, Fill my
  4 unchanged.
- Fresh-start on return when the finished game is older than a threshold.
- Rename the collision: in-pairing action "Play again"; Landing keeps
  "Start a new game". "Leave" moves out of the play footer into Settings with
  a confirm.
- Fix History "+" and Home so they land on the new-game screen when the
  current game is complete.
- Events: extend `rematch.source` with the new provenance values
  (`repeat`, `chips`) — schema change, needs `event-lake.md` update.

### Phase 2 — icons (second change, same branch)
Swap emoji used as icons in buttons, nav, headings and labels for Lucide
icons; report bundle size before/after (budget: about +10 KB gzip).

### Phase 3 — wider pass (decided and built 2026-12-03)
Behind a second flag, `release_ux_pass` (default off), unless noted:
- **Join: guest by default.** One "Join game" button claims the guest seat;
  a small "I created this game" link covers a host on a new device. Invite
  links land straight on that button.
- **Create: straight to the board.** Creating claims the host seat and lands
  on the board with the pinned code and Share invite; the "Game created"
  step, its tip jar and Premium tease go away.
- **"You" and "your partner"** replace Player A / B in the UI; push
  notification text changes unflagged.
- **Game code moves to Settings** (a Pairing group, alongside Leave) once
  both players have joined.
- **One install hint**, dismissible, on the board only.
- Unflagged: text labels on the bottom nav; one shared choice form for
  create and play-again with a proper remove icon.

Not in this pass: History and Premium redesign, nicknames, server-side seat
auto-assignment.

### Phase 4 — nav and form polish (decided and built 2026-12-16)
- **Pill glide:** one active indicator slides between bottom-nav tabs (iOS
  curve), with press-shrink feedback and a selection haptic in the native
  shell. Streak badge removed from the nav.
- **Nav doesn't move:** reported in the iPhone home-screen app, where the nav
  sits higher or lower on Home. Fix: the document no longer scrolls; page
  content scrolls inside an app container so iOS can't shift fixed elements.
- **Add a choice:** a circular "+" button; tapping it grows into a new field
  and a fresh "+" appears below.
- **Ideas on demand:** on the play-again hub, usual suspects and Fill my 4
  move into a "Need ideas?" bottom sheet.
- Brief: `misc/coding-team/choices-replay/004-nav-add-ideas.md`.

## Build log (2026-12-03)
- Phase 1 built, code-reviewed (two medium findings fixed: typeahead
  reopening / Places session token, stale Premium copy), browser-checked
  against a stubbed API. Backend 190 tests, frontend 20, build clean.
- Phase 2: `lucide-react` added, +3.9 kB gzip on the main bundle.
- `rematch` event is schema v2 (`source` gains `repeat`); chip taps are not
  tracked separately.
- Known gap while the flag is off: the backend already lets anyone start,
  but the old UI still shows the Premium "skip the wait" upsell. Keep the
  flag-off window short.
- Not verified: iOS/native shell, real push, a partner starting a game while
  the other is on the hub (relies on existing polling).

- Phases 1–2 merged as projects#119 (2026-12-03).
- Phase 3 built behind `release_ux_pass`, code-reviewed. Review found that
  one-tap "Join game" would silently take over an occupied guest seat (the
  server re-mints the seat token on every claim). Fixed with an opt-in
  `claimSeat` field `onlyIfFree`: an occupied seat returns 409 `SEAT_TAKEN`
  and the join screen offers an explicit "Take over on this device".
  Older clients and the flag-off UI still take over as before.
- Known wrinkle: "Leave this pairing" only clears the device, so rejoining
  with the code hits `SEAT_TAKEN` and needs the explicit take-over tap.
- Creating now asks for push permission after two network calls instead of
  one; watch push opt-in once the flag is on.

- Phase 3 merged as projects#120 (2026-12-04).
- Phase 4 built: page content now scrolls inside `.app-scroll` (document
  never scrolls); nav pill glides via a single indicator; circular add
  button grows into the new row; "Need ideas?" sheet (`BottomSheet.jsx`)
  holds usual suspects and Fill my 4 in a separate labelled section.
  Checked in headless Chromium only (nav rect identical across routes and
  after scroll / input blur). Main bundle +1 kB gzip.
- Trade-offs: tapping the iOS status bar no longer scrolls to the top
  (that only works on the document scroller); `fill4_shown` now fires each
  time the sheet opens.

## Open questions
- What Christine actually taps is still unobserved; worth watching once the
  flag is on.

## Task briefs
`misc/coding-team/choices-replay/001-paired-replay-loop.md`,
`002-lucide-icons.md`, `003-wider-ux-pass.md`.

## Ops tasks (running list)
- Backend deploy required for D1 (Lambda change). No new env vars so far.
- After deploy, flip `release_replay_loop` in the admin Flags tab (staging first).
- `release_ux_pass` is a separate flag; needs the backend deployed first (seat guard, push copy).
- Check Stripe product/price descriptions and marketing copy for the retired out-of-turn perk.
- Vault: `/vault-sync` before shipping; `Choices Webapp.md` premium-perk
  entry must be updated for D1.
