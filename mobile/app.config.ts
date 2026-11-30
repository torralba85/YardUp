import type { ExpoConfig } from "expo/config";

const config: ExpoConfig = {
  name: "LotFoundry",
  slug: "lotfoundry",
  version: "2.0.0",
  platforms: ["android"],
  updates: { enabled: false },
  android: {
    package: "com.lotfoundry.app",
    versionCode: 100,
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
        enableMinifyInReleaseBuilds: true,
        enableShrinkResourcesInReleaseBuilds: true,
      },
    }],
    "./plugins/with-release-signing.cjs",
  ],
};

export default config;
