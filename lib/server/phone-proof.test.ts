import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  verifyIdToken: vi.fn(),
  deleteUser: vi.fn(),
}));

vi.mock("firebase-admin/auth", () => ({
  getAuth: () => ({ verifyIdToken: mocks.verifyIdToken, deleteUser: mocks.deleteUser }),
}));
vi.mock("@/lib/server/firebase-admin", () => ({ getAdminApp: () => ({}) }));

import {
  PHONE_PROOF_MAX_AGE_SECONDS,
  discardPhoneProofUser,
  readPhoneProofToken,
  verifyPhoneProof,
} from "./phone-proof";

const NOW_MS = Date.UTC(2026, 11, 7, 18, 10, 0);
const AUTH_TIME = Math.floor(NOW_MS / 1000) - 5 * 60;

function phoneOnlyToken(overrides: Record<string, unknown> = {}) {
  return {
    uid: "phone-check-1",
    phone_number: "+16265550100",
    auth_time: AUTH_TIME,
    firebase: { sign_in_provider: "phone", identities: { phone: ["+16265550100"] } },
    ...overrides,
  };
}

beforeEach(() => {
  mocks.verifyIdToken.mockReset();
  mocks.deleteUser.mockReset();
});
afterEach(() => vi.restoreAllMocks());

describe("verifyPhoneProof", () => {
  it("accepts a fresh phone-only sign-in for exactly that number", async () => {
    mocks.verifyIdToken.mockResolvedValue(phoneOnlyToken());
    await expect(verifyPhoneProof("token", "+16265550100", NOW_MS)).resolves.toEqual({
      uid: "phone-check-1",
      phone: "+16265550100",
      verifiedAt: new Date(AUTH_TIME * 1000).toISOString(),
    });
  });

  it("rejects a token that doesn't verify", async () => {
    mocks.verifyIdToken.mockRejectedValue(Object.assign(new Error("bad"), { code: "auth/argument-error" }));
    await expect(verifyPhoneProof("forged", "+16265550100", NOW_MS)).resolves.toBeNull();
  });

  it("rejects a different number", async () => {
    mocks.verifyIdToken.mockResolvedValue(phoneOnlyToken());
    await expect(verifyPhoneProof("token", "+16265550199", NOW_MS)).resolves.toBeNull();
  });

  it("rejects a session that didn't sign in by phone, or that has other sign-in methods", async () => {
    mocks.verifyIdToken.mockResolvedValue(
      phoneOnlyToken({ firebase: { sign_in_provider: "google.com", identities: { phone: ["+16265550100"] } } }),
    );
    await expect(verifyPhoneProof("token", "+16265550100", NOW_MS)).resolves.toBeNull();

    // A real account with a phone attached must never pass as a throwaway check.
    mocks.verifyIdToken.mockResolvedValue(
      phoneOnlyToken({
        firebase: {
          sign_in_provider: "phone",
          identities: { phone: ["+16265550100"], "google.com": ["123"], email: ["jane@example.com"] },
        },
      }),
    );
    await expect(verifyPhoneProof("token", "+16265550100", NOW_MS)).resolves.toBeNull();

    mocks.verifyIdToken.mockResolvedValue(phoneOnlyToken({ email: "jane@example.com" }));
    await expect(verifyPhoneProof("token", "+16265550100", NOW_MS)).resolves.toBeNull();
  });

  it("rejects a check older than the window", async () => {
    mocks.verifyIdToken.mockResolvedValue(
      phoneOnlyToken({ auth_time: Math.floor(NOW_MS / 1000) - PHONE_PROOF_MAX_AGE_SECONDS - 1 }),
    );
    await expect(verifyPhoneProof("token", "+16265550100", NOW_MS)).resolves.toBeNull();
  });
});

describe("discardPhoneProofUser", () => {
  it("deletes the throwaway user", async () => {
    mocks.deleteUser.mockResolvedValue(undefined);
    await discardPhoneProofUser("phone-check-1");
    expect(mocks.deleteUser).toHaveBeenCalledWith("phone-check-1");
  });

  it("logs and carries on when the delete fails", async () => {
    mocks.deleteUser.mockRejectedValue(new Error("denied"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(discardPhoneProofUser("phone-check-1")).resolves.toBeUndefined();
    expect(log).toHaveBeenCalled();
  });
});

describe("readPhoneProofToken", () => {
  it("reads a plausible string and nothing else", () => {
    expect(readPhoneProofToken({ phoneProof: "abc" })).toBe("abc");
    expect(readPhoneProofToken({ phoneProof: "" })).toBeNull();
    expect(readPhoneProofToken({ phoneProof: 42 })).toBeNull();
    expect(readPhoneProofToken({ phoneProof: "x".repeat(5000) })).toBeNull();
    expect(readPhoneProofToken(null)).toBeNull();
  });
});
