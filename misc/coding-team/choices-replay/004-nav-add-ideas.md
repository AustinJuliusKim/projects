# 004 — Nav glide + fixed nav, circular add button, ideas sheet (choices-webapp frontend)

Branch `claude/funny-noether-ivped4` (restarted from main@7b8d965; #119 and #120 merged). Plan: `apps/choices-webapp/docs/ux-replay-overhaul.md`. Frontend only, unflagged unless noted. React 19, `lucide-react` per-icon imports, no emoji, existing CSS tokens. Honour `prefers-reduced-motion` for every animation below (no transition/animation, end state only).

## 1. Bottom nav: pill glide (`components/BottomNav.jsx`, `styles.css`)
- Replace the per-tab active background with ONE indicator element inside `.bottom-nav` that slides to the active tab — the iOS segmented/tab "glide". Give tabs a fixed equal width so the indicator position is pure CSS: e.g. `--i` (active index) set inline on the nav, indicator `transform: translateX(calc(var(--i) * (TAB_W + GAP)))`, transition ~360ms `cubic-bezier(0.32, 0.72, 0, 1)` (iOS curve). Tab count varies (Premium hidden when `!authEnabled`), so the index is computed from the filtered list.
- No glide on first paint (indicator just appears in place); glide only on change. The nav is a root sibling in `main.jsx`, so it stays mounted across routes — verify the transition actually runs on route change.
- Active tab label/icon colour transitions as today.
- **Press-shrink**: while pressed (`:active`), the tab's icon+label scale to ~0.88 with a quick ease, springing back on release (slight overshoot curve is fine). Must not shift layout.
- **Haptic**: on a tab tap that changes the tab, in the native shell only (`isNative` from `lib/platform.js`), fire `Haptics.selectionChanged()` from `@capacitor/haptics` (already a dependency; follow the `.catch(() => {})` pattern used in PlayView). No-op on web.
- **Remove the streak badge** (`bottom-nav-badge` markup + CSS, `readStreak` import in BottomNav). Keep `lib/streakCache.js` — other modules use it. Keep the exported `ICONS` (onboarding NavPeek uses it); check NavPeek still renders.
- Accessible names stay the visible labels; `aria-current` kept.

## 2. Nav must not move between pages (iPhone home-screen app)
Reported: in the installed iPhone app (PWA / native shell) the nav sits at a different height on Home than on other tabs. Headless Chromium measures it identical on every route, so the cause is iOS viewport behaviour. Home is the only area with long, scrollable content and text inputs; iOS moves `position: fixed` elements when the document itself scrolls/rubber-bands and leaves the layout viewport offset after the keyboard closes.
Fix structurally so the document never scrolls:
- `html, body` height 100% and `overflow: hidden`; `#root` (or a new wrapper in `main.jsx` around `renderView()` only, e.g. `<main className="app-scroll">`) becomes the scroller: `position: fixed; inset: 0; overflow-y: auto; -webkit-overflow-scrolling: touch; overscroll-behavior-y: contain`. `TopBar`, `BottomNav`, `Onboarding` stay outside it.
- Anything that assumed window scrolling must keep working: `body.no-scroll` (OnboardingOverlay) must also lock `.app-scroll`; confetti origin math uses getBoundingClientRect (fine); `.fab` stays fixed; check the history pager, admin view, and any `window.scroll*` (none found).
- After an input blurs on iOS (focusout with no new focused input), reset `window.scrollTo(0, 0)` so a keyboard-shifted layout viewport snaps back. Keep it tiny and in one place (e.g. a hook in `main.jsx`).
- Scroll position should reset to top on route change (it used to, implicitly, because pages swapped the document) — scroll the `.app-scroll` element to 0 when the hash changes.
- Verify with Playwright that the nav rect is identical across `#/` (board, and play-again hub on a stale complete game), `#/history`, `#/settings`, at 390×844 with `isMobile`/`hasTouch`, including after scrolling the hub to the bottom and after focusing then blurring a choice input. Say plainly that real-iPhone behaviour is unverified.

## 3. Circular "add a choice" button (`features/game/ChoiceForm.jsx`)
- Replace the full-width "Add a choice" button with a circular icon-only button (`Plus`, ~48px, ghost/border style, `aria-label="Add a choice"`), left-aligned under the last row (match the row's left edge).
- On tap: a new row is appended and the new input visibly **grows out of the circle** — starts at the circle's size/position/radius and expands to the full row width and normal radius (~280ms, iOS curve), then receives focus; the circular button reappears below the new row (fade/scale in) while `choices.length < MAX_CHOICES`. Use a CSS keyframe on the newly added row only (track the index just added; clear it after the animation). Remove-row behaviour unchanged.
- Applies to both create and play-again (shared component).

## 4. "Need ideas?" sheet on the play-again hub (`features/game/NewGameScreen.jsx`, hub mode only)
- Remove the inline "Usual suspects" chips and the inline `FillMyFour` from the hub screen. In their place, one quiet text button "Need ideas?" (Lucide `Lightbulb`), placed under the choice rows / add button.
- Tapping it opens an iOS-style **bottom sheet**: dimmed backdrop fades in, sheet slides up from the bottom (~360ms iOS curve), rounded top corners, grab handle, respects `safe-area-inset-bottom`, sits above the bottom nav (z-index), max-height ~70vh with internal scroll. Contents: heading "Need ideas?", the usual-suspects chips (same ranking/exclusion as today, label "Your usual suspects", hidden when empty), then `FillMyFour` (same props/behaviour/provenance as today), and a "Done" button.
- Tapping a chip fills the next empty slot exactly as today and closes the sheet. A successful Fill my 4 fills and closes the sheet. Closing: backdrop tap, Done, Escape, and swipe-down on the handle area is a nice-to-have (skip if it adds real complexity).
- Accessibility: `role="dialog"`, `aria-modal="true"`, `aria-labelledby` the heading; focus moves into the sheet on open and returns to the "Need ideas?" button on close; background scroll locked (`.app-scroll`).
- If there are no chips AND Fill my 4 is unavailable/hidden, still show the button only if the sheet would have content; otherwise hide it.
- Create screen and flag-off rematch form: unchanged apart from item 3.
- Build the sheet as a small reusable `components/BottomSheet.jsx`.

## Tests / validation
Pure logic only if any is added (`src/lib/*.test.mjs`). Run frontend `npm test && npm run build`; report main-bundle gzip delta (currently ~93.1 kB). Browser-check with a copy of `/tmp/claude-0/-home-user-projects/ef85a48d-56b7-5d5a-82f5-359eb2a5d1f6/scratchpad/navmeasure.mjs` (stub API, both flags on; `localStorage choices:onboarded=1` hides onboarding — verify the actual key in `lib/onboardingStore.js`): nav rect across routes as in item 2; mid-glide screenshot after a tab click (~150ms) to prove it animates; add-button grow (mid-animation screenshot) on create and hub; sheet open/closed screenshots and chip-fills-and-closes; reduced-motion run (`reducedMotion: "reduce"` context) shows no transitions. Look at the screenshots and fix visual problems. Report verified vs not.

Do not commit, do not deploy, do not edit the vault.
