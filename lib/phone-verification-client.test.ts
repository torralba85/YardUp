import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ConfirmationResult, User, UserCredential } from "firebase/auth";

const {
  mockAuthState,
  proofAuth,
  recaptchaClearMock,
  recaptchaConstructorMock,
  signInWithPhoneNumberMock,
  signOutMock,
} = vi.hoisted(() => ({
  mockAuthState: { currentUser: null as User | null },
  proofAuth: { name: "partner-phone-proof" },
  recaptchaClearMock: vi.fn(),
  recaptchaConstructorMock: vi.fn(),
  signInWithPhoneNumberMock: vi.fn(),
  signOutMock: vi.fn(),
}));

vi.mock("@/lib/firebase", () => ({
  auth: mockAuthState,
  getPhoneProofAuth: () => proofAuth,
}));

vi.mock("firebase/auth", () => {
  class MockRecaptchaVerifier {
    clear = recaptchaClearMock;

    constructor(...args: unknown[]) {
      recaptchaConstructorMock(...args);
    }
  }

  return {
    RecaptchaVerifier: MockRecaptchaVerifier,
    signInWithPhoneNumber: (...args: unknown[]) => signInWithPhoneNumberMock(...args),
    signOut: (...args: unknown[]) => signOutMock(...args),
  };
});

import {
  PHONE_PROOF_REUSE_MS,
  createFirebasePhoneVerifier,
  phoneVerificationErrorMessage,
} from "@/lib/phone-verification-client";

function makeMockUser(options: { uid?: string; isAnonymous?: boolean } = {}): User {
  return {
    uid: options.uid ?? "user-123",
    isAnonymous: options.isAnonymous ?? false,
    getIdToken: vi.fn().mockResolvedValue("account-token"),
  } as unknown as User;
}

/** A confirmation whose `confirm` signs in a throwaway phone-only user. */
function confirmationFor(token = "proof-token"): { result: ConfirmationResult; confirm: ReturnType<typeof vi.fn> } {
  const proofUser = { uid: "phone-check-1", getIdToken: vi.fn().mockResolvedValue(token) };
  const confirm = vi.fn().mockResolvedValue({ user: proofUser } as unknown as UserCredential);
  return { result: { confirm } as unknown as ConfirmationResult, confirm };
}

describe("phoneVerificationErrorMessage", () => {
  it("maps a wrong code to the required copy", () => {
    expect(phoneVerificationErrorMessage({ code: "auth/invalid-verification-code" })).toBe(
      "That code didn't match. Check the text and try again.",
    );
  });

  it.each([
    "auth/invalid-verification-code",
    "auth/code-expired",
    "auth/too-many-requests",
    "auth/invalid-phone-number",
    "auth/quota-exceeded",
    "auth/captcha-check-failed",
  ])("maps %s to a distinct plain sentence with no vendor names or codes", (code) => {
    const message = phoneVerificationErrorMessage({
      code,
      message: `Firebase: Error (${code}).`,
    });
    expect(message).toBeTruthy();
    expect(message).not.toBe(phoneVerificationErrorMessage({ code: "auth/unknown" }));
    expect(message).not.toMatch(/firebase|google|recaptcha|auth\//i);
  });

  it("falls back cleanly for unknown errors and non-objects", () => {
    const fallback = phoneVerificationErrorMessage(null);
    expect(fallback).toBeTruthy();
    expect(fallback).not.toMatch(/firebase|google|recaptcha|auth\//i);
    expect(phoneVerificationErrorMessage(new Error("Firebase: internal (auth/internal-error)"))).toBe(
      fallback,
    );
    expect(phoneVerificationErrorMessage({ code: "auth/something-unexpected" })).toBe(fallback);
  });
});

describe("createFirebasePhoneVerifier", () => {
  let host: HTMLDivElement;

  beforeEach(() => {
    vi.clearAllMocks();
    signOutMock.mockResolvedValue(undefined);
    mockAuthState.currentUser = null;
    host = document.createElement("div");
    host.id = "partner-phone-recaptcha";
    document.body.appendChild(host);
  });

  afterEach(() => {
    host.remove();
    vi.useRealTimers();
  });

  it("checks the code in the separate session, never on the homeowner's account, and holds the proof", async () => {
    mockAuthState.currentUser = makeMockUser();
    const { result, confirm } = confirmationFor();
    signInWithPhoneNumberMock.mockResolvedValue(result);
    const verifier = createFirebasePhoneVerifier("partner-phone-recaptcha");

    await expect(verifier.sendCode("+14155550123")).resolves.toEqual({ alreadyVerified: false });
    expect(signInWithPhoneNumberMock).toHaveBeenCalledWith(proofAuth, "+14155550123", expect.anything());
    // The reCAPTCHA belongs to the separate session too.
    expect(recaptchaConstructorMock).toHaveBeenCalledWith(proofAuth, expect.any(HTMLElement), { size: "invisible" });

    await expect(verifier.confirmCode(" 123456 ")).resolves.toBe("+14155550123");
    expect(confirm).toHaveBeenCalledWith("123456");
    expect(signOutMock).toHaveBeenCalledWith(proofAuth);
    expect(verifier.proofFor("+14155550123")).toBe("proof-token");
    expect(verifier.proofFor("+14155550199")).toBeNull();
  });

  it("reports a number already proven on this page without texting again", async () => {
    mockAuthState.currentUser = makeMockUser();
    signInWithPhoneNumberMock.mockResolvedValue(confirmationFor().result);
    const verifier = createFirebasePhoneVerifier("partner-phone-recaptcha");
    await verifier.sendCode("+14155550123");
    await verifier.confirmCode("123456");
    signInWithPhoneNumberMock.mockClear();

    await expect(verifier.sendCode("+14155550123")).resolves.toEqual({ alreadyVerified: true });
    expect(signInWithPhoneNumberMock).not.toHaveBeenCalled();
  });

  it("lets a proof lapse after the reuse window, and keeps it from another account", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-07T18:00:00Z"));
    mockAuthState.currentUser = makeMockUser();
    signInWithPhoneNumberMock.mockResolvedValue(confirmationFor().result);
    const verifier = createFirebasePhoneVerifier("partner-phone-recaptcha");
    await verifier.sendCode("+14155550123");
    await verifier.confirmCode("123456");

    mockAuthState.currentUser = makeMockUser({ uid: "someone-else" });
    expect(verifier.proofFor("+14155550123")).toBeNull();

    mockAuthState.currentUser = makeMockUser();
    expect(verifier.proofFor("+14155550123")).toBe("proof-token");
    vi.setSystemTime(new Date(Date.now() + PHONE_PROOF_REUSE_MS + 1));
    expect(verifier.proofFor("+14155550123")).toBeNull();
  });

  it("keeps a finished proof through reset, which only drops a half-done check", async () => {
    mockAuthState.currentUser = makeMockUser();
    signInWithPhoneNumberMock.mockResolvedValue(confirmationFor().result);
    const verifier = createFirebasePhoneVerifier("partner-phone-recaptcha");
    await verifier.sendCode("+14155550123");
    await verifier.confirmCode("123456");

    verifier.reset();
    expect(verifier.proofFor("+14155550123")).toBe("proof-token");
  });

  it("renders each send into its own element and removes the old one, so a resend works", async () => {
    mockAuthState.currentUser = makeMockUser();
    signInWithPhoneNumberMock.mockResolvedValue(confirmationFor().result);
    const verifier = createFirebasePhoneVerifier("partner-phone-recaptcha");

    await verifier.sendCode("+14155550123");
    const first = recaptchaConstructorMock.mock.calls[0][1] as HTMLElement;
    await verifier.sendCode("+14155550123");
    const second = recaptchaConstructorMock.mock.calls[1][1] as HTMLElement;

    expect(second).not.toBe(first);
    expect(first.isConnected).toBe(false);
    expect(second.isConnected).toBe(true);
    expect(recaptchaClearMock).toHaveBeenCalledTimes(1);
  });

  it("clears its widget when the send fails", async () => {
    mockAuthState.currentUser = makeMockUser();
    signInWithPhoneNumberMock.mockRejectedValue(Object.assign(new Error("quota"), { code: "auth/quota-exceeded" }));
    const verifier = createFirebasePhoneVerifier("partner-phone-recaptcha");

    await expect(verifier.sendCode("+14155550123")).rejects.toMatchObject({ code: "auth/quota-exceeded" });
    expect(recaptchaClearMock).toHaveBeenCalledTimes(1);
    expect(host.childElementCount).toBe(0);
  });

  it("keeps the pending code for a retry when the code is wrong, and holds no proof", async () => {
    mockAuthState.currentUser = makeMockUser();
    const { result, confirm } = confirmationFor();
    confirm.mockRejectedValueOnce(Object.assign(new Error("bad code"), { code: "auth/invalid-verification-code" }));
    signInWithPhoneNumberMock.mockResolvedValue(result);
    const verifier = createFirebasePhoneVerifier("partner-phone-recaptcha");
    await verifier.sendCode("+14155550123");

    await expect(verifier.confirmCode("000000")).rejects.toMatchObject({ code: "auth/invalid-verification-code" });
    expect(verifier.proofFor("+14155550123")).toBeNull();
    await expect(verifier.confirmCode("123456")).resolves.toBe("+14155550123");
  });

  it("won't confirm a code for an account other than the one that asked for it", async () => {
    mockAuthState.currentUser = makeMockUser();
    const { result, confirm } = confirmationFor();
    signInWithPhoneNumberMock.mockResolvedValue(result);
    const verifier = createFirebasePhoneVerifier("partner-phone-recaptcha");
    await verifier.sendCode("+14155550123");

    mockAuthState.currentUser = makeMockUser({ uid: "someone-else" });
    await expect(verifier.confirmCode("123456")).rejects.toThrow("Request a verification code first.");
    expect(confirm).not.toHaveBeenCalled();
  });

  it("throws when signed out or anonymous", async () => {
    const verifier = createFirebasePhoneVerifier("partner-phone-recaptcha");
    await expect(verifier.sendCode("+14155550123")).rejects.toThrow("Sign in to verify your phone number.");
    mockAuthState.currentUser = makeMockUser({ isAnonymous: true });
    await expect(verifier.sendCode("+14155550123")).rejects.toThrow("Sign in to verify your phone number.");
    expect(signInWithPhoneNumberMock).not.toHaveBeenCalled();
  });

  it("drops a send that a reset overtook", async () => {
    mockAuthState.currentUser = makeMockUser();
    let resolveSend: (value: ConfirmationResult) => void = () => {};
    signInWithPhoneNumberMock.mockReturnValue(new Promise<ConfirmationResult>((resolve) => { resolveSend = resolve; }));
    const verifier = createFirebasePhoneVerifier("partner-phone-recaptcha");

    const sending = verifier.sendCode("+14155550123");
    verifier.reset();
    resolveSend(confirmationFor().result);
    await sending;

    await expect(verifier.confirmCode("123456")).rejects.toThrow("Request a verification code first.");
  });
});
