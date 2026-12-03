import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const mobileRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const buildGradlePath = resolve(mobileRoot, "android/app/build.gradle");
const manifestPath = resolve(mobileRoot, "android/app/src/main/AndroidManifest.xml");

const gradle = readFileSync(buildGradlePath, "utf8");
if (!gradle.includes('apply from: file("../../plugins/release-signing.gradle")')) {
  throw new Error("Prebuilt android/app/build.gradle is missing release-signing.gradle.");
}

const releaseBlock = gradle.match(/\brelease\s*\{[\s\S]*?\}/);
if (!releaseBlock) {
  throw new Error("Prebuilt android/app/build.gradle is missing a release buildType.");
}
if (/signingConfigs\.debug/.test(releaseBlock[0])) {
  throw new Error("Prebuilt release buildType still references signingConfigs.debug.");
}

const manifest = readFileSync(manifestPath, "utf8");
const intentFilters = manifest.match(/<intent-filter\b[\s\S]*?<\/intent-filter>/g) ?? [];
if (intentFilters.some((block) => block.includes("android.intent.category.BROWSABLE"))) {
  throw new Error("Prebuilt AndroidManifest.xml still contains a BROWSABLE intent-filter.");
}

if (!/apply plugin: ['"]com\.google\.gms\.google-services['"]/.test(gradle)) {
  throw new Error("Prebuilt android/app/build.gradle does not apply the google-services plugin.");
}
if (!existsSync(resolve(mobileRoot, "android/app/google-services.json"))) {
  throw new Error("Prebuild did not copy google-services.json into android/app.");
}
if (!existsSync(resolve(mobileRoot, "modules/google-id/android/build.gradle"))) {
  throw new Error("The local Credential Manager module is missing.");
}

const gradleProps = readFileSync(resolve(mobileRoot, "android/gradle.properties"), "utf8");
if (!/^android\.enableMinifyInReleaseBuilds=true$/m.test(gradleProps)) {
  throw new Error("Prebuilt gradle.properties does not enable R8 minification in release builds.");
}
if (!/^android\.enableShrinkResourcesInReleaseBuilds=true$/m.test(gradleProps)) {
  throw new Error("Prebuilt gradle.properties does not enable resource shrinking in release builds.");
}

console.log("Verified prebuilt release signing guard, R8 flags, and manifest intent-filters.");
