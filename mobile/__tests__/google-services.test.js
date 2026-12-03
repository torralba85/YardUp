const { spawnSync } = require("node:child_process");
const { mkdtempSync, readFileSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join, resolve } = require("node:path");
const { afterAll, describe, expect, test } = require("@jest/globals");

const mobileRoot = resolve(__dirname, "..");
const PLACEHOLDER = "scripts/fixtures/google-services.placeholder.json";
const tempDirs = [];

function verifyGoogleServices(file, release = false) {
  const result = spawnSync(
    process.execPath,
    ["scripts/verify-google-services.mjs", file, ...(release ? ["--release"] : [])],
    { cwd: mobileRoot, encoding: "utf8" },
  );
  return { status: result.status, stderr: result.stderr.trim().split(/\r?\n/).filter(Boolean) };
}

afterAll(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
});

describe("google-services.json handling", () => {
  test("the real config is gitignored and never committed", () => {
    const ignored = readFileSync(resolve(mobileRoot, ".gitignore"), "utf8").split(/\r?\n/);
    expect(ignored).toContain("google-services.json");
  });

  test("ignores only the generated top-level native folders, not local modules", () => {
    const ignored = readFileSync(resolve(mobileRoot, ".gitignore"), "utf8").split(/\r?\n/);
    expect(ignored).toContain("/android/");
    expect(ignored).not.toContain("android/");
  });

  test("the CI placeholder is well formed but can never pass the release check", () => {
    expect(verifyGoogleServices(PLACEHOLDER)).toEqual({ status: 0, stderr: [] });
    expect(verifyGoogleServices(PLACEHOLDER, true)).toEqual({
      status: 1,
      stderr: [
        "project_id is not yardup-2026.",
        "project_number is not 166268911022.",
        "mobilesdk_app_id is not the registered com.lotfoundry.app app.",
      ],
    });
  });

  test("rejects a config without the web OAuth client Google sign-in needs", () => {
    const dir = mkdtempSync(join(tmpdir(), "lotfoundry-gs-"));
    tempDirs.push(dir);
    const file = join(dir, "google-services.json");
    writeFileSync(file, JSON.stringify({
      client: [{
        client_info: { android_client_info: { package_name: "com.lotfoundry.app" } },
        oauth_client: [{ client_id: "x", client_type: 1 }],
        api_key: [{ current_key: "k" }],
      }],
    }));
    expect(verifyGoogleServices(file)).toEqual({
      status: 1,
      stderr: ["No web OAuth client (client_type 3); Google sign-in needs default_web_client_id."],
    });
  });

  test("rejects a missing file without echoing anything from it", () => {
    expect(verifyGoogleServices(join(tmpdir(), "lotfoundry-missing-google-services.json"))).toEqual({
      status: 1,
      stderr: ["google-services.json is missing or is not valid JSON."],
    });
  });
});
