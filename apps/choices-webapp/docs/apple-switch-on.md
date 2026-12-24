# Turning on the Apple features

Sign in with Apple, iPhone notifications and App Store purchases are in the
code and off. Each stays off until its settings below are filled in. They can
go live separately, but purchases need sign-in first.

Everything here needs a paid Apple Developer membership. Turn each piece on in
the preview stack first.

Private keys (`.p8`) go in as one line, without the BEGIN and END lines, as SAM
parameter overrides. Never commit them.

## 1. Sign-in on iPhone

Apple Developer: enable Sign in with Apple on the app id
`com.austinjuliuskim.choices`, create a Services ID, and create a key. Return
URL: `https://<CognitoDomainPrefix>.auth.<region>.amazoncognito.com/oauth2/idpresponse`.

| Where | Setting |
| --- | --- |
| Stack | `AppleTeamId`, `AppleServicesId`, `AppleSignInKeyId`, `AppleSignInPrivateKey` |
| Stack | `NativeCallbackUrl` = `com.austinjuliuskim.choices://auth` |
| `.env.ios` | `VITE_COGNITO_DOMAIN`, `VITE_COGNITO_CLIENT_ID` (stack outputs) |
| `.env.ios` | `VITE_NATIVE_AUTH_REDIRECT` = the same callback URL |
| `.env.ios` | `VITE_APPLE_SIGNIN_ENABLED` = `true` |

The website shows the Apple button on its next deploy. Apple requires an
equivalent to Google sign-in in the iOS app (guideline 4.8), so don't ship
native sign-in with Google alone.

Apple and Google sign-ins are separate accounts, even with the same email.

Check on a device: the browser returns to the app, and signing out then in
lets you pick a different account.

**Known gap.** Apple asks apps to revoke its sign-in token when an account is
deleted. Cognito keeps that token, so we can't. Apple's
[TN3194](https://developer.apple.com/documentation/technotes/tn3194-handling-account-deletions-and-revoking-tokens-for-sign-in-with-apple)
allows for this: delete the account anyway and tell the person how to remove
access, which the delete screen does. If App Review objects, the fix is to
capture the token at sign-in.

## 2. Notifications on iPhone

Apple Developer: enable Push Notifications on the app id and create an APNs
key. Xcode: add the Push Notifications capability (this breaks free
personal-team signing, which is why it isn't in the project yet).

| Where | Setting |
| --- | --- |
| Stack | `AppleTeamId`, `ApnsKeyId`, `ApnsPrivateKey` |
| Stack | `ApnsEnvironment` = `sandbox` only for builds run from Xcode |
| `.env.ios` | `VITE_NATIVE_PUSH_ENABLED` = `true` |

## 3. App Store purchases

App Store Connect: sign the Paid Apps agreement, then create a monthly and a
yearly auto-renewable subscription in one group. The planned prices are $4.99
and $29.99. The app shows whatever price is set there.

| Where | Setting |
| --- | --- |
| Stack | `AppleIapProductMonthly`, `AppleIapProductAnnual`, `AppleAppId` (numeric) |
| Stack | `AppleIapAllowSandbox` = `true` during TestFlight and App Review |
| `.env.ios` | `VITE_IAP_PRODUCT_MONTHLY`, `VITE_IAP_PRODUCT_ANNUAL` |
| App Store Connect | Server notifications, version 2: `https://choices.austinjuliuskim.com/api/appstore-notifications` |

While `AppleIapAllowSandbox` is `true`, TestFlight purchases, which cost
nothing, unlock Premium. Set it back to `false` after approval if that matters;
each later review needs it on again.

Test in the sandbox: buy, renew, cancel, refund, restore on a second device,
and restore while signed in to a different Choices account (it should refuse).

## Before submitting

- **Privacy manifest and App Store privacy answers** need new entries, all
  linked to the person: name, email address and user id (sign-in), device id
  (notifications), purchase history (purchases).
- **`privacy.html`** describes only what is live today. Add:
  - Sign-in: "If you sign in with Apple, we receive your name, an email
    address (Apple can hide your real one) and an account ID."
  - Notifications: "If you allow notifications on iPhone, we store a device
    token and send alerts through Apple."
  - Purchases: "If you subscribe in the iPhone app, Apple takes the payment. We
    receive the plan, the dates and a transaction ID, never your card."
- **`delete-account.html`** needs: "Deleting your account does not cancel a
  subscription bought in the iPhone app. Cancel it in your App Store settings."
- **`terms.html`** needs: "Subscriptions bought in the iPhone app are billed by
  Apple, renew until you cancel in your App Store settings, and follow Apple's
  refund rules. Deleting your account does not cancel them."

## After launch: the website and the app side by side

The website updates on every merge. An app version stays on people's phones for
months, so the server has to keep working with old ones.

- **Turn on `release_ios_store_link`** in Admin, Flags once the listing is live.
  iPhone browsers then see "Get Choices for iPhone" on the winner screen. It
  needs `AppleAppId`. Taps are recorded as `app-store` link clicks.
- **Only add to the API.** Don't remove or rename an action, or a field the app
  reads. `backend/nativeContract.test.mjs` lists what version 1.0 needs and
  fails if a change would break it. Extend it with each App Store release.
- **Keep `release_` flags the app reads.** An installed app treats a flag the
  server no longer sends as off, so deleting one takes the feature away.
- **Retire old versions with `MinIosVersion`.** Older installs then see an
  "Update Choices" screen at their next launch. Set it only once the newer
  version is live in the App Store. Needs `AppleAppId` for the store button.
- **Don't turn on the firewall's CAPTCHA rules** (`BotRuleMode=Enforce` in
  `ops/edge-waf.yaml`) as they stand. The app can't show a CAPTCHA, and neither
  can the website yet, so nobody could create a game.
- **Hidden Apple emails.** Someone who hides their email and then pays on the
  website only gets Stripe's receipts if Stripe's sending domain is registered
  under Sign in with Apple's email relay settings.
