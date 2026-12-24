# Android app (Google Play)

A small Android app (`../android`) that shows the live website full screen in
the phone's browser, called a Trusted Web Activity. Every web deploy updates it.
A new store release is needed only when something in `android/` changes.

## What differs inside the app

The app opens `/?app=android`, and `frontend/src/lib/androidApp.mjs` remembers
that for the tab. Then:

- No Premium tab, prices, Stripe checkout, billing portal, tips or upsells.
  Google Play allows this as long as nothing is sold in the app. Members who
  sign in still get what they paid for. They cancel on the website.
- Games count as `android` in the Traction tab.
- Invite links still open in the browser, not the app.

Selling Premium inside the app needs Google Play Billing, which isn't built.

## Build

GitHub Actions (`choices-android`) builds every change and keeps a debug APK as
an artifact, for trying on a phone. Locally, with Android Studio or JDK 17 and
the Android SDK:

```sh
cd android
./gradlew assembleDebug                                                 # live site
./gradlew assembleDebug -PhostName=preview.choices.austinjuliuskim.com  # preview
```

A debug build shows a browser address bar, because the site doesn't vouch for
its key. That is expected.

## First release

1. **Play Console account.** Register as an organization ($25 once, needs the
   D-U-N-S number). Create the app: name "Choices: What to Eat" or your pick,
   free, app not game, United States only.
2. **Upload key.** Make it once, keep it and its password somewhere safe, and
   never commit it:

   ```sh
   keytool -genkeypair -v -keystore ~/choices-upload.jks -alias upload \
     -keyalg RSA -keysize 2048 -validity 10000
   ```

   Then create `android/keystore.properties` (ignored by git):

   ```
   storeFile=/full/path/choices-upload.jks
   storePassword=...
   keyAlias=upload
   keyPassword=...
   ```

3. **Build** `./gradlew bundleRelease` and upload
   `app/build/outputs/bundle/release/app-release.aab` to internal testing.
   Raise `versionCode` in `app/build.gradle` for every later upload.
4. **Prove the site and app share an owner.** In Play Console, find App signing
   and copy the SHA-256 of the **app signing key** (Google's, not the upload
   key). Replace `frontend/public/.well-known/assetlinks.json` with this, then
   deploy the site:

   ```json
   [{
     "relation": ["delegate_permission/common.handle_all_urls"],
     "target": {
       "namespace": "android_app",
       "package_name": "com.austinjuliuskim.choices",
       "sha256_cert_fingerprints": ["AA:BB:..."]
     }
   }]
   ```

   Until this is live the app shows an address bar and notifications come from
   the browser instead of Choices.
5. **Check on a phone** through internal testing (below), then promote it.

## Check on a real phone

- No address bar, dark status bar, splash screen fades into the site.
- Sign in with Google returns to the app.
- No Premium tab, price, tip or upsell on Home, History, Settings, the create
  screen or the winner screen, both signed in and out, and still none after
  signing in.
- Turn notifications: the prompt appears, and an alert arrives as Choices.
- Share invite and Share the reveal open Android's share sheet.
- An order button opens and Back returns to the winner screen.
- Opening an invite link from Messages opens the browser.
- The Traction tab counts the finished game under Android.
- In Chrome itself, the site still shows Premium and prices.

## Play Console forms

- **Privacy policy:** `https://choices.austinjuliuskim.com/privacy.html`
- **Account deletion URL:** `https://choices.austinjuliuskim.com/delete-account.html`
- **Data safety:** answer from the privacy policy. Collected: name, email and
  user ID (sign-in), approximate location (optional, near me), in-app activity
  and the choices people type, crash and performance data. No ads and nothing
  sold. Encrypted in transit: yes. Deletion available: yes.
- **App access:** give the reviewer a game code and how to play both sides, plus
  a test account with Premium.
- **Ads:** none. Order buttons on the winner screen are affiliate links; check
  the form's wording before answering.
