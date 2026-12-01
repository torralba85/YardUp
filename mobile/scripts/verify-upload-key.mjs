import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PACKAGE_ID = "com.lotfoundry.app";
const SHA256_FINGERPRINT_RE = /^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/;

const scriptDir = dirname(fileURLToPath(import.meta.url));
const defaultAssetLinksPath = resolve(
  scriptDir,
  "../../public/.well-known/assetlinks.json",
);

export function normalizeFingerprint(value) {
  return String(value ?? "").trim().toUpperCase();
}

export function verifyUploadKeyAgainstAssetLinks(
  uploadKeySha256,
  assetLinksPath = defaultAssetLinksPath,
) {
  const normalized = normalizeFingerprint(uploadKeySha256);
  if (!SHA256_FINGERPRINT_RE.test(normalized)) {
    throw new Error(
      "LOTFOUNDRY_UPLOAD_KEY_SHA256 must be a colon-separated 32-byte SHA-256 fingerprint.",
    );
  }

  const parsed = JSON.parse(readFileSync(assetLinksPath, "utf8"));
  if (!Array.isArray(parsed)) {
    throw new Error("Digital Asset Links file must be a JSON array.");
  }

  const statement = parsed.find(
    (entry) =>
      entry?.target?.namespace === "android_app" &&
      entry?.target?.package_name === PACKAGE_ID,
  );
  if (!statement) {
    throw new Error(`Digital Asset Links has no android_app entry for ${PACKAGE_ID}.`);
  }

  const fingerprints = Array.isArray(statement.target?.sha256_cert_fingerprints)
    ? statement.target.sha256_cert_fingerprints.map(normalizeFingerprint)
    : [];

  if (!fingerprints.includes(normalized)) {
    throw new Error(
      `Upload certificate fingerprint is not listed in Digital Asset Links for ${PACKAGE_ID}.`,
    );
  }

  return normalized;
}

const invokedDirectly =
  process.argv[1] &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (invokedDirectly) {
  const assetLinksArg = process.argv[2];
  verifyUploadKeyAgainstAssetLinks(
    process.env.LOTFOUNDRY_UPLOAD_KEY_SHA256,
    assetLinksArg ? resolve(assetLinksArg) : defaultAssetLinksPath,
  );
  console.log(`Verified Play upload certificate against Digital Asset Links for ${PACKAGE_ID}.`);
}
