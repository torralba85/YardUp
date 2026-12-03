import { expect, test } from "@jest/globals";
import config, { GOOGLE_SERVICES_FILE } from "../app.config";

test("keeps the existing Play application ID and reserves the native version", () => {
  expect(config.platforms).toEqual(["android"]);
  expect(config.android?.package).toBe("com.lotfoundry.app");
  expect(config.android?.versionCode).toBe(100);
  expect(config.version).toBe("2.0.0");
  expect(config.updates?.enabled).toBe(false);
  expect(config.android?.intentFilters).toBeUndefined();
});

test("wires React Native Firebase to the configured google-services.json", () => {
  expect(config.plugins).toContain("@react-native-firebase/app");
  expect(config.android?.googleServicesFile).toBe(GOOGLE_SERVICES_FILE);
});

test("builds with the Kotlin version React Native Firebase 27 supports", () => {
  const buildProperties = config.plugins?.find(
    (plugin): plugin is [string, { android: { kotlinVersion?: string } }] =>
      Array.isArray(plugin) && plugin[0] === "expo-build-properties",
  );
  const [major, minor] = (buildProperties?.[1].android.kotlinVersion ?? "0.0").split(".").map(Number);
  expect(major > 2 || (major === 2 && minor >= 4)).toBe(true);
});
