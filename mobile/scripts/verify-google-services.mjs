import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Check a google-services.json for the native app without printing its values.
 *
 *   node scripts/verify-google-services.mjs <file>            shape only (PR builds)
 *   node scripts/verify-google-services.mjs <file> --release  must be the real yardup-2026 app
 *
 * The release check is what keeps the CI placeholder out of signed bundles.
 */
export const PACKAGE_NAME = "com.lotfoundry.app";
export const RELEASE_PROJECT_ID = "yardup-2026";
export const RELEASE_PROJECT_NUMBER = "166268911022";
export const RELEASE_APP_ID = "1:166268911022:android:444b00d46416fd13305c3f";

/** @returns {string[]} problems found; empty when the file is acceptable. */
export function googleServicesProblems(json, { release = false } = {}) {
  const problems = [];
  const client = Array.isArray(json?.client)
    ? json.client.find((entry) => entry?.client_info?.android_client_info?.package_name === PACKAGE_NAME)
    : undefined;
  if (!client) {
    return [`No client for ${PACKAGE_NAME}.`];
  }
  const webClient = (client.oauth_client ?? []).find((entry) => entry?.client_type === 3 && entry?.client_id);
  if (!webClient) {
    problems.push("No web OAuth client (client_type 3); Google sign-in needs default_web_client_id.");
  }
  if (!client.api_key?.some((entry) => typeof entry?.current_key === "string" && entry.current_key)) {
    problems.push("No API key.");
  }
  if (release) {
    if (json?.project_info?.project_id !== RELEASE_PROJECT_ID) {
      problems.push(`project_id is not ${RELEASE_PROJECT_ID}.`);
    }
    if (json?.project_info?.project_number !== RELEASE_PROJECT_NUMBER) {
      problems.push(`project_number is not ${RELEASE_PROJECT_NUMBER}.`);
    }
    if (client.client_info?.mobilesdk_app_id !== RELEASE_APP_ID) {
      problems.push(`mobilesdk_app_id is not the registered ${PACKAGE_NAME} app.`);
    }
  }
  return problems;
}

const isMain = Boolean(process.argv[1]) && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const [file, flag] = process.argv.slice(2);
  if (!file) {
    console.error("Usage: node scripts/verify-google-services.mjs <google-services.json> [--release]");
    process.exit(2);
  }
  let json;
  try {
    json = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    console.error("google-services.json is missing or is not valid JSON.");
    process.exit(1);
  }
  const problems = googleServicesProblems(json, { release: flag === "--release" });
  if (problems.length) {
    for (const problem of problems) console.error(problem);
    process.exit(1);
  }
  console.log(`google-services.json is valid${flag === "--release" ? " for a release build" : ""}.`);
}
