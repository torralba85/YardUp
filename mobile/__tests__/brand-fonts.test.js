const { existsSync } = require("node:fs");
const { resolve } = require("node:path");
const { expect, test } = require("@jest/globals");
const { default: config, BRAND_FONT_FAMILIES } = require("../app.config");

test("embeds every brand font file through the expo-font plugin", () => {
  const pluginEntry = (config.plugins ?? []).find(
    (plugin) => Array.isArray(plugin) && plugin[0] === "expo-font",
  );
  expect(pluginEntry).toEqual(["expo-font", { android: { fonts: BRAND_FONT_FAMILIES } }]);
  expect(BRAND_FONT_FAMILIES.map((family) => family.fontFamily)).toEqual([
    "SpaceGrotesk",
    "Manrope",
  ]);
  for (const family of BRAND_FONT_FAMILIES) {
    for (const definition of family.fontDefinitions) {
      expect(existsSync(resolve(__dirname, "..", definition.path))).toBe(true);
    }
  }
});
