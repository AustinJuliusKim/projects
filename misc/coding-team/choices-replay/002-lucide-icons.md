# 002 — Replace UI emoji with Lucide icons (choices-webapp frontend)

Run after 001 is merged into the working tree. Plan: `apps/choices-webapp/docs/ux-replay-overhaul.md`.

- Add `lucide-react` (ISC) to `frontend/package.json`. Named per-icon imports only (`import { Plus } from "lucide-react"`), never a namespace/dynamic import, so Vite tree-shakes.
- Replace emoji used as icons in UI chrome — buttons, nav, headings, labels, hints, banners — across `frontend/src` (find them all; includes Landing, CreatePairingView, JoinView, PlayView, WinnerFace, NewGameScreen, FillMyFour, History, Premium, Settings, onboarding steps, NearMeToggle, GameCode). Headings generally just lose the emoji; buttons get a leading icon where it aids recognition, otherwise text only.
- Icon conventions: 18–20px inline with text, `strokeWidth` 1.8 to match `BottomNav`, `currentColor`, `aria-hidden` (text carries the label). Extend `components/Button.jsx`/`NavButton.jsx` with an optional `icon` prop if that is cleaner than ad-hoc markup. Optionally swap BottomNav's hand-inlined paths for Lucide equivalents (onboarding NavPeek imports `ICONS` — keep it in sync).
- KEEP emoji in: push notification text (backend), the share-card canvas (`revealCard.js`) unless trivially removable, and the streak flame may become the `Flame` icon in UI but stays emoji in cached-badge text if markup can't change.
- Report bundle size before/after (`npm run build` output, gzip JS) — must grow by no more than ~10 KB gzip.
- Validate: `npm test && npm run build`. Do not commit.
