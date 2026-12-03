# LotFoundry native Android release

The native app uses Expo SDK 58, Android target API 36 and compile API 37. The Play application ID is `com.lotfoundry.app`. The native line starts at version code 100 and version name 2.0.0. Check the [current Play target SDK requirement](https://support.google.com/googleplay/android-developer/answer/11926878) and the highest version accepted by Play before a release.

## Verification

From `mobile/` with Node 22, Java 21 and Android SDK platform and build tools 37 installed:

```sh
npm ci
npm run typecheck
npm run lint
npm test
npm run doctor
npx expo install --check
npm run prebuild:android
```

Expo generates `mobile/android/` from the checked-in configuration. The root web project uses its own package and CI. The mobile project imports the shared pure `lib/` domain modules and design tokens through Metro (`mobile/lib/shared-core.ts`), and verifies the Play upload certificate against `public/.well-known/assetlinks.json` via `mobile/scripts/verify-upload-key.mjs`.

## Firebase, App Check and Google sign-in

The app uses React Native Firebase (`app`, `auth`, `firestore`, `app-check`) against the shared `yardup-2026` project. Its Firebase Android BoM 35 ships Kotlin 2.4 metadata, so `app.config.ts` raises Kotlin from React Native's default 2.2 to 2.4.20. That is the newest Kotlin for which Expo SDK 58's `pika-compiler` 1.1.0 is published. Recheck both before changing either version. Google sign-in goes through Android Credential Manager in the local Expo module `modules/google-id`, which returns a Google ID token that Firebase Auth exchanges for a session. Firestore and Identity Toolkit enforce App Check, so release builds attest with Play Integrity before any auth or profile call (`lib/firebase.ts`, `appCheckReady`).

`google-services.json` is never committed because the repository is public.

- **PR checks** use the fake `scripts/fixtures/google-services.placeholder.json` through `LOTFOUNDRY_GOOGLE_SERVICES_FILE`. Those builds compile but cannot sign in.
- **Signed releases** decode the `LOTFOUNDRY_GOOGLE_SERVICES_JSON_BASE64` secret of the `play-production` environment. `scripts/verify-google-services.mjs --release` fails the job unless it is the registered `com.lotfoundry.app` app in `yardup-2026`, so the placeholder can never ship.
- **Local builds** fetch the real file into the gitignored `mobile/google-services.json`:

  ```sh
  firebase apps:sdkconfig ANDROID 1:166268911022:android:444b00d46416fd13305c3f --project yardup-2026 -o google-services.json
  ```

Google sign-in needs an Android OAuth client for each signing certificate that installs the app. Register each SHA-1 and SHA-256 in Firebase project settings for the Android app. Then fetch `google-services.json` again and update the secret.

| Install source | Certificate |
|---|---|
| Play tracks (internal testing through production) | Play app signing key |
| Internal app sharing | Play's internal app sharing certificate |
| Local `adb` installs of debug builds | A private per-machine debug keystore, never the template's public `android/app/debug.keystore` |

For local debug builds, create a debug keystore once outside the repository (`keytool -genkeypair -v -keystore ~/.android/lotfoundry-debug.keystore -alias androiddebugkey -storepass android -keypass android -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Android Debug,O=Android,C=US"`). Then build with `ORG_GRADLE_PROJECT_LOTFOUNDRY_DEBUG_STORE_FILE` pointing to it, and register only that certificate's fingerprints.

App Check's Play Integrity provider requires the `PLAY_RECOGNIZED` verdict. Internal app sharing installs are re-signed with a different certificate, so expect App Check to reject their auth and Firestore calls. Test accounts on a Play track install, or on a debug build with a debug token. For a debug build, run it once and copy the App Check debug token from logcat. Register the token in Firebase App Check, then set `EXPO_PUBLIC_FIREBASE_APPCHECK_DEBUG_TOKEN` for later debug runs. Release bundles drop the debug branch and never contain the token.

## Generate a signed bundle

Dispatch **Native Android** on `master` after release approval. The job uses the existing `play-production` environment. It checks the upload certificate, verifies the signed bundle, audits its final manifest and publishes the AAB and the R8 mapping as one workflow artifact. Download that artifact from the completed run. Expo OTA updates and EAS-managed signing are disabled.

For an authorized local recovery build, supply the upload keystore by secure local path and populate the following Gradle environment variables from the authorized secret source:

- `ORG_GRADLE_PROJECT_LOTFOUNDRY_STORE_FILE`
- `ORG_GRADLE_PROJECT_LOTFOUNDRY_STORE_PASSWORD`
- `ORG_GRADLE_PROJECT_LOTFOUNDRY_KEY_ALIAS`
- `ORG_GRADLE_PROJECT_LOTFOUNDRY_KEY_PASSWORD`

```sh
npm run prebuild:android
cd android
./gradlew --no-daemon :app:bundleRelease
```

On Windows, use `gradlew.bat`. Verify the bundle with `jarsigner`, compare its actual signer fingerprint with the Play upload certificate, and run the manifest audit on the output of `bundletool dump manifest`. Keep the mapping file with the exact AAB it came from.

## Play distribution

1. With Andrew’s approval, use internal app sharing for approved early builds. Test on a dedicated device or emulator with a separate install state because Play re-signs internal sharing builds. Expect sign-in and Firestore to fail App Check on these installs (see above), so use them for UI checks only.
2. Upload the feature-complete v1 and its R8 mapping to the Internal testing track on separate approval. Confirm the Play install, account flows, Studio behavior, and a license-tester Certificate purchase before promoting.
3. Add release notes describing user-visible changes and deferred Cesium and splat views. With Andrew’s approval, set the production rollout percentage and submit for review. Andrew publishes through managed publishing when the release is ready.
4. Check version and signing on a Play-installed device after release. If a regression requires rollback, halt the rollout and prepare a corrected build with a higher version code.
