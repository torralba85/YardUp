const { execFileSync } = require("node:child_process");
const { mkdtempSync, readFileSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join, resolve } = require("node:path");
const { describe, expect, test } = require("@jest/globals");

const mobileRoot = resolve(__dirname, "..");
const repoRoot = resolve(mobileRoot, "..");
const verifyUploadKeyScript = resolve(mobileRoot, "scripts/verify-upload-key.mjs");
const auditManifestScript = resolve(mobileRoot, "scripts/audit-manifest.py");
const assetLinksPath = resolve(repoRoot, "public/.well-known/assetlinks.json");

function pythonCommand() {
  for (const candidate of ["python3", "python"]) {
    try {
      execFileSync(candidate, ["--version"], { stdio: "ignore" });
      return candidate;
    } catch {
      // Try next executable name.
    }
  }
  throw new Error("Python 3 is required to run audit-manifest.py tests.");
}

describe("verify-upload-key.mjs", () => {
  test("accepts a fingerprint present in public/.well-known/assetlinks.json", () => {
    const assetLinks = JSON.parse(readFileSync(assetLinksPath, "utf8"));
    const entry = assetLinks.find((item) => item?.target?.package_name === "com.lotfoundry.app");
    const firstFingerprint = entry?.target?.sha256_cert_fingerprints?.[0];
    expect(firstFingerprint).toBeDefined();

    const output = execFileSync(process.execPath, [verifyUploadKeyScript], {
      env: { ...process.env, LOTFOUNDRY_UPLOAD_KEY_SHA256: firstFingerprint.toLowerCase() },
      encoding: "utf8",
    });
    expect(output).toContain("com.lotfoundry.app");
  });

  test("rejects an unlisted or malformed fingerprint", () => {
    const unlisted = Array.from({ length: 32 }, () => "AA").join(":");
    expect(() =>
      execFileSync(process.execPath, [verifyUploadKeyScript], {
        env: { ...process.env, LOTFOUNDRY_UPLOAD_KEY_SHA256: unlisted },
        stdio: "pipe",
      }),
    ).toThrow();

    expect(() =>
      execFileSync(process.execPath, [verifyUploadKeyScript], {
        env: { ...process.env, LOTFOUNDRY_UPLOAD_KEY_SHA256: "not-a-fingerprint" },
        stdio: "pipe",
      }),
    ).toThrow();
  });
});

describe("audit-manifest.py", () => {
  const python = pythonCommand();

  function runAudit(xml) {
    const dir = mkdtempSync(join(tmpdir(), "lf-manifest-"));
    try {
      const file = join(dir, "AndroidManifest.xml");
      writeFileSync(file, xml, "utf8");
      return execFileSync(python, [auditManifestScript, file], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  const validManifest = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="com.lotfoundry.app">
  <uses-sdk android:minSdkVersion="24" android:targetSdkVersion="36" />
  <permission android:name="com.lotfoundry.app.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION" android:protectionLevel="signature" />
  <uses-permission android:name="android.permission.INTERNET" />
  <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
  <uses-permission android:name="com.android.vending.BILLING" />
  <uses-permission android:name="com.lotfoundry.app.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION" />
  <application>
    <activity android:name=".MainActivity">
      <intent-filter>
        <action android:name="android.intent.action.MAIN" />
        <category android:name="android.intent.category.LAUNCHER" />
      </intent-filter>
    </activity>
  </application>
</manifest>`;

  test("accepts the expected v1 manifest including signature-protected AndroidX private receiver", () => {
    expect(runAudit(validManifest)).toContain("Verified the native release application ID");
  });

  test("rejects a browsable deep-link intent filter", () => {
    const withBrowsable = validManifest.replace(
      "</intent-filter>",
      '<category android:name="android.intent.category.BROWSABLE" /></intent-filter>',
    );
    expect(() => runAudit(withBrowsable)).toThrow();
  });

  test("rejects unexpected permissions such as RECORD_AUDIO or POST_NOTIFICATIONS", () => {
    const withMic = validManifest.replace(
      '<uses-permission android:name="com.android.vending.BILLING" />',
      '<uses-permission android:name="com.android.vending.BILLING" /><uses-permission android:name="android.permission.RECORD_AUDIO" />',
    );
    expect(() => runAudit(withMic)).toThrow();
  });

  test("rejects wrong target SDK or package", () => {
    expect(() => runAudit(validManifest.replace('targetSdkVersion="36"', 'targetSdkVersion="34"'))).toThrow();
    expect(() => runAudit(validManifest.replace('package="com.lotfoundry.app"', 'package="com.example.other"'))).toThrow();
  });
});
