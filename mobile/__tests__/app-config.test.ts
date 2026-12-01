import { expect, test } from "@jest/globals";
import config from "../app.config";

test("keeps the existing Play application ID and reserves the native version", () => {
  expect(config.platforms).toEqual(["android"]);
  expect(config.android?.package).toBe("com.lotfoundry.app");
  expect(config.android?.versionCode).toBe(100);
  expect(config.version).toBe("2.0.0");
  expect(config.updates?.enabled).toBe(false);
  expect(config.android?.intentFilters).toBeUndefined();
});
