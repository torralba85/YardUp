const { withAndroidManifest, withAppBuildGradle } = require("expo/config-plugins");

const script = 'apply from: file("../../plugins/release-signing.gradle")';
const debugReleaseSigning = /(\brelease\s*\{[^{}]*?)[ \t]*signingConfig\s+signingConfigs\.debug[ \t]*(?:\r?\n|$)/;

module.exports = function withReleaseSigning(config) {
  config = withAppBuildGradle(config, (mod) => {
    const source = mod.modResults.contents;
    if (source.includes(script)) return mod;
    if (mod.modResults.language !== "groovy" || !debugReleaseSigning.test(source)) {
      throw new Error("The Expo Android template changed. Review release signing before building.");
    }
    mod.modResults.contents = source.replace(debugReleaseSigning, "$1") + "\n" + script + "\n";
    return mod;
  });

  return withAndroidManifest(config, (mod) => {
    // Expo can generate a package-name scheme even when no scheme is configured.
    for (const application of mod.modResults.manifest.application ?? []) {
      for (const activity of application.activity ?? []) {
        if (!activity["intent-filter"]) continue;
        activity["intent-filter"] = activity["intent-filter"].filter((filter) =>
          !filter.category?.some((category) => category.$["android:name"] === "android.intent.category.BROWSABLE"),
        );
      }
    }
    return mod;
  });
};
