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

1. With Andrew’s approval, use internal app sharing for approved early builds. Test on a dedicated device or emulator with a separate install state because Play re-signs internal sharing builds.
2. Upload the feature-complete v1 and its R8 mapping to the Internal testing track on separate approval. Confirm the Play install, account flows, Studio behavior, and a license-tester Certificate purchase before promoting.
3. Add release notes describing user-visible changes and deferred Cesium and splat views. With Andrew’s approval, set the production rollout percentage and submit for review. Andrew publishes through managed publishing when the release is ready.
4. Check version and signing on a Play-installed device after release. If a regression requires rollback, halt the rollout and prepare a corrected build with a higher version code.
