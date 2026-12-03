import type { ExpoConfig } from "expo/config";

const SPACE_GROTESK = "./node_modules/@expo-google-fonts/space-grotesk";
const MANROPE = "./node_modules/@expo-google-fonts/manrope";

/**
 * A LOT MORE type: Space Grotesk for display, Manrope for body (AGENTS.md).
 * Embedded at build time as Android XML font families, so `fontFamily` plus
 * `fontWeight` in `lib/theme.ts` pick the right file with no runtime loading.
 * Only the weights `TYPOGRAPHY` uses are bundled.
 */
export const BRAND_FONT_FAMILIES = [
  {
    fontFamily: "SpaceGrotesk",
    fontDefinitions: [
      { path: `${SPACE_GROTESK}/500Medium/SpaceGrotesk_500Medium.ttf`, weight: 500 },
      { path: `${SPACE_GROTESK}/600SemiBold/SpaceGrotesk_600SemiBold.ttf`, weight: 600 },
    ],
  },
  {
    fontFamily: "Manrope",
    fontDefinitions: [
      { path: `${MANROPE}/400Regular/Manrope_400Regular.ttf`, weight: 400 },
      { path: `${MANROPE}/600SemiBold/Manrope_600SemiBold.ttf`, weight: 600 },
    ],
  },
];

/**
 * Firebase Android config for `com.lotfoundry.app` in `yardup-2026`. It is not
 * committed (the repo is public): release builds write it from the
 * `play-production` secret, PR verification uses the obviously fake
 * `scripts/fixtures/google-services.placeholder.json`, and local builds fetch
 * the real one (see `RELEASE.md`). `scripts/verify-google-services.mjs` keeps
 * the placeholder out of signed bundles.
 */
export const GOOGLE_SERVICES_FILE =
  process.env.LOTFOUNDRY_GOOGLE_SERVICES_FILE?.trim() || "./google-services.json";

const config: ExpoConfig = {
  name: "LotFoundry",
  slug: "lotfoundry",
  version: "2.0.0",
  platforms: ["android"],
  updates: { enabled: false },
  android: {
    package: "com.lotfoundry.app",
    versionCode: 100,
    googleServicesFile: GOOGLE_SERVICES_FILE,
    icon: "../public/icon-512.png",
    adaptiveIcon: {
      foregroundImage: "../public/icon-512-transparent.png",
      backgroundColor: "#F5F5F0",
    },
    permissions: ["android.permission.ACCESS_NETWORK_STATE", "com.android.vending.BILLING"],
    blockedPermissions: [
      "android.permission.SYSTEM_ALERT_WINDOW",
      "android.permission.READ_EXTERNAL_STORAGE",
      "android.permission.WRITE_EXTERNAL_STORAGE",
      "android.permission.VIBRATE",
      "android.permission.RECORD_AUDIO",
      "android.permission.POST_NOTIFICATIONS",
    ],
  },
  plugins: [
    "expo-router",
    "@react-native-firebase/app",
    ["expo-splash-screen", {
      image: "../public/icon-512-transparent.png",
      backgroundColor: "#F5F5F0",
      imageWidth: 128,
    }],
    ["expo-build-properties", {
      android: {
        minSdkVersion: 24,
        compileSdkVersion: 37,
        targetSdkVersion: 36,
        buildToolsVersion: "37.0.0",
        // Firebase Android BoM 35 (firebase-auth 25) ships Kotlin 2.4 metadata;
        // React Native Firebase 27 supports only Kotlin >= 2.4 (RN 0.88 defaults to 2.2).
        // Expo SDK 58 pins pika-compiler 1.1.0, published for Kotlin 2.4.0 to 2.4.20.
        kotlinVersion: "2.4.20",
        enableMinifyInReleaseBuilds: true,
        enableShrinkResourcesInReleaseBuilds: true,
      },
    }],
    ["expo-font", { android: { fonts: BRAND_FONT_FAMILIES } }],
    "./plugins/with-release-signing.cjs",
  ],
};

export default config;
