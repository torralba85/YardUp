import { describe, expect, test } from "@jest/globals";
import { ApiClientError } from "../lib/api-client";
import { APP_CHECK_MESSAGE, authErrorMessage } from "../lib/auth/auth-errors";

describe("authErrorMessage", () => {
  test("maps Google ID error codes to user copy and returns null on cancellation", () => {
    expect(authErrorMessage({ code: "CANCELLED" })).toBeNull();

    const noCredential = authErrorMessage({ code: "NO_CREDENTIAL" });
    const notConfigured = authErrorMessage({ code: "NOT_CONFIGURED" });
    const unavailable = authErrorMessage({ code: "UNAVAILABLE" });
    const failed = authErrorMessage({ code: "FAILED" });

    for (const copy of [noCredential, notConfigured, unavailable, failed]) {
      expect(typeof copy).toBe("string");
      expect(copy && copy.length).toBeGreaterThan(0);
    }
    expect(noCredential).not.toBe(failed);
  });

  test("returns userMessage for ApiClientError instances", () => {
    const err = new ApiClientError("x", 503, undefined, "The service is busy.", true);
    expect(authErrorMessage(err)).toBe("The service is busy.");
  });

  test("maps Firebase Auth, Firestore, and App Check codes to specific copy", () => {
    const fallback = authErrorMessage({});
    const network = authErrorMessage({ code: "auth/network-request-failed" });
    const permission = authErrorMessage({ code: "firestore/permission-denied" });
    const appCheck = authErrorMessage({ code: "appCheck/fetch-status-error" });

    for (const copy of [network, permission, appCheck]) {
      expect(typeof copy).toBe("string");
      expect(copy && copy.length).toBeGreaterThan(0);
      expect(copy).not.toBe(fallback);
    }
  });

  test("preserves plain validation Error messages while redacting coded SDK internals", () => {
    expect(authErrorMessage(new Error("Confirm that you are 18…"))).toBe(
      "Confirm that you are 18…",
    );

    const plainObjectSdkError = authErrorMessage({
      code: "auth/internal-error",
      message: "secret internals",
    });
    expect(typeof plainObjectSdkError).toBe("string");
    expect(plainObjectSdkError && plainObjectSdkError.length).toBeGreaterThan(0);
    expect(plainObjectSdkError).not.toContain("secret internals");

    const errorInstanceSdkError = authErrorMessage(
      Object.assign(new Error("secret internals"), { code: "auth/internal-error" }),
    );
    expect(errorInstanceSdkError).toBe(plainObjectSdkError);
    expect(errorInstanceSdkError).not.toContain("secret internals");
  });
});

describe("authErrorMessage App Check failures", () => {
  test("recognizes App Check rejections from every SDK path", () => {
    for (const error of [
      { code: "appCheck/fetch-status-error" },
      { code: "auth/firebase-app-check-token-is-invalid" },
      { code: "auth/invalid-app-check-token" },
      { code: "auth/unknown", nativeErrorMessage: "Firebase App Check token is invalid." },
      { code: "firestore/unauthenticated" },
    ]) {
      expect(authErrorMessage(error)).toBe(APP_CHECK_MESSAGE);
    }
  });
});
