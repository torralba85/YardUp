const { defineConfig } = require("eslint/config");
const expo = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expo,
  { ignores: [".expo/**", "android/**", "ios/**", "dist/**", "coverage/**"] },
  { files: ["**/*.cjs", "__tests__/**/*.js"], languageOptions: { globals: { __dirname: "readonly" } } },
  {
    files: ["app/**/*.{ts,tsx}", "lib/**/*.{ts,tsx}"],
    rules: { "no-console": ["error", { allow: ["error"] }] },
  },
]);
