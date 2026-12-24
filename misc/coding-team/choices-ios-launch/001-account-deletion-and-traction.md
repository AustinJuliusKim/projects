# 001 — Account deletion + admin traction panel (choices-webapp)

Branch `claude/project-thread-u96gac`. Area: `apps/choices-webapp`. Follow existing conventions (injected fakes, `HttpError` codes, pure reducers, comments that say why). No new flags. Do not touch `frontend/public/` (privacy.html and terms.html are being written separately). Do not commit, deploy, or edit the vault.

## Part A — in-app account deletion (App Store 5.1.1(v))

### Backend: new action `deleteAccount` (signed-in only, else 401 SIGN_IN_REQUIRED)
Require `body.confirm === true`, else 400 `CONFIRM_REQUIRED`. Steps in this order; every step idempotent, so a retry after a partial failure finishes the job:
1. **Stripe first.** If billing is enabled and there may be a customer: delete the Stripe customer (`customers.del`), which also cancels its subscriptions immediately. New `deleteCustomer` in `billing.mjs` using `toBillingError`; treat "already gone" (`resource_missing`) as success. If the stored record says active/past_due but has no `stripeCustomerId`, use `reconcileByEmail` to find it. Any other Stripe failure aborts BEFORE anything is erased: never leave a deleted account being billed.
2. **Tombstone `USER#{sub}`**: overwrite with `{ pk, deletedAt, version, ttl: now + 7 days }` only (no email, name, stats). Retry on version race. If already a tombstone, continue.
3. **Unlink**: paginated Scan for `PAIR#` items with userA/userB = sub and `GAME#` items with players.A/B = sub. For each, a conditional UpdateCommand that nulls only that seat's user id. PAIR#: also bump `version`, so an in-flight move loses its optimistic lock and reloads rather than writing the id back. GAME#: if no signed-in player remains, set the standard 30-day `ttl` (same rule as `archivePut`). Ignore ConditionalCheckFailed. The partner's game, history and seat tokens must keep working; the deleted user's device carries on as a guest. A user can hold both seats.
4. **Cognito last**: `AdminDeleteUserCommand` (add `@aws-sdk/client-cognito-identity-provider`), `UserPoolId` = `USER_POOL_ID`, `Username` = the `cognito:username` claim. `verifyIdToken` must return it as `username`, falling back to `sub`. `UserNotFoundException` = success.
Return `{ ok: true }`.

**Tombstone must hold.** Today `loadUser(...) ?? emptyUser(...)` recreates records, and Stripe sends `customer.subscription.deleted` right after step 1. While a tombstone exists: `updateUserPremium` does nothing; `completionItems` skips that user; `ensureUser`, `doSetOnboarded` and `bumpUserAiUses` throw 401 `ACCOUNT_DELETED`; `claimSeat` with a leftover token links no user. Check every other `loadUser` call. The webhook still returns 200 and still emits `sub_cancelled`.

No new analytics event. Log no ids.

### template.yaml
Grant ApiFunction `cognito-idp:AdminDeleteUser` on the UserPool ARN only, conditional on `HasCognito`. No circular dependency.

### Frontend
- `api.js`: `deleteAccount()`. Use a plain `post`, not `mutate`.
- `SettingsView.jsx`, signed-in: a "Delete account" row in its own group, using the existing inline-confirm pattern ("Leave this pairing"). Copy, plainly: "This permanently deletes your account, history and streak. Your partner keeps the games you played together." If premium is active (`useMe`), add: "Your Premium subscription ends right away, with no refund for the time left." Buttons: "Keep account" / danger "Delete account", busy state, inline error; on failure the user stays signed in and can retry.
- On success: `invalidateMe()`, then `signOut()` (clears the session, streak cache and hosted-UI cookie). Keep the pairing identity on the device.
- New settings group visible to everyone, including guests and the native shell: "Privacy policy" and "Terms", linking to `/privacy.html` and `/terms.html`. Web: `target="_blank" rel="noopener"`. Native: `Browser.open` with the `WEB_ORIGIN` URL, same pattern as PlayView. Also link both beside the purchase buttons in `PremiumView.jsx` (small muted line).

## Part B — traction panel (`#/admin`)

The Venture Plan kill criteria, 90 days after iOS launch: under 1,000 monthly users, under 10 paying subscribers, or under 1 in 4 games looping. Show where we are against those.

### Backend: new owner-only action `getAdminTraction` (`assertAdmin`)
One paginated projected Scan over `PAIR#`, `GAME#`, `USER#` (never project tokens, code, email or name) feeding a PURE reducer `aggregateTraction(items, { now })` in `admin.mjs`. Counts only, never a record or an id. Return:
- `gamesCompleted30d`, `gamesCompleted7d`, `gamesCompletedPrev7d`
- `activePairings30d`: distinct pairings with a game completed in the last 30 days
- `loop: { eligible, looped, rate }`: eligible = games completed between 30 days and 3 days ago (newer ones have not had a fair chance). Looped = a later game exists in the same pairing (a `GAME#` with a higher number, or `PAIR#.gameNumber` higher). `rate` is null when eligible is 0.
- `payingSubscribers` (status active or past_due WITH a `stripeSubId`), `cancelling` (subset with `cancelAtPeriodEnd`), `complimentary` (active without a `stripeSubId`, i.e. admin grants)
- `accounts`: USER# records, tombstones excluded
- `targets: { monthlyUsers: 1000, payingSubscribers: 10, loopRate: 0.25 }`, `generatedAt`
**Exclude the synthetic canary**: it plays one real game a day with choices all starting "Canary " (`ops/canary.yaml`). Exclude those pairings and games here, and in `aggregateActive`.

### Frontend
New "Traction" tab in `AdminScreen` (Dashboard / Traction / Flags), own component, fetched once on mount with a Refresh button and NO polling (the scan is wider than the dashboard's). Reuse `StatTile`/admin styles (extract if needed). Show each kill criterion as value vs target, then supporting counts. Be honest in the labels: guests have no identity, so monthly users is shown as "about N" = 2 x active pairings with a hint saying it is an estimate; the loop hint says it counts rematches in the same pairing only and cannot see a guest starting a new pairing. Show "—" when the rate is null, not 0%.

## Tests
Backend (`handler.test.mjs`, `admin.test.mjs`): 401/confirm; Stripe failure erases nothing; happy path order and tombstone content; webhook after deletion does not recreate the user; a completing game does not recreate the user; unlink bumps PAIR# version and leaves the partner's id; retry when already tombstoned completes; the reducer (30/7/3-day boundaries, loop via GAME# and via PAIR#, null rate, canary excluded, paying vs complimentary). `getAdminTraction` owner-gated and its response contains no ids.
Update docs that list actions (README or handler header) if they do so today.

Run: backend `npm test`; frontend `npm test && npm run build`. Report changes, results, trade-offs and ops tasks.
