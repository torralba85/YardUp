import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ConfirmationResult, PhoneAuthCredential, User, UserCredential } from "firebase/auth";

const {
  mockAuthState,
  recaptchaClearMock,
  recaptchaConstructorMock,
  verifyPhoneNumberMock,
  phoneAuthProviderConstructorMock,
  phoneCredentialStaticMock,
  linkWithPhoneNumberMock,
  updatePhoneNumberMock,
} = vi.hoisted(() => ({
  mockAuthState: { currentUser: null as User | null },
  recaptchaClearMock: vi.fn(),
  recaptchaConstructorMock: vi.fn(),
  verifyPhoneNumberMock: vi.fn(),
  phoneAuthProviderConstructorMock: vi.fn(),
  phoneCredentialStaticMock: vi.fn(),
  linkWithPhoneNumberMock: vi.fn(),
  updatePhoneNumberMock: vi.fn(),
}));

vi.mock("@/lib/firebase", () => ({
  auth: mockAuthState,
}));

vi.mock("firebase/auth", () => {
  class MockRecaptchaVerifier {
    clear = recaptchaClearMock;

    constructor(...args: unknown[]) {
      recaptchaConstructorMock(...args);
    }
  }

  class MockPhoneAuthProvider {
    verifyPhoneNumber = verifyPhoneNumberMock;

    constructor(...args: unknown[]) {
      phoneAuthProviderConstructorMock(...args);
    }

    static credential(...args: unknown[]) {
      return phoneCredentialStaticMock(...args);
    }
  }

  return {
    RecaptchaVerifier: MockRecaptchaVerifier,
    PhoneAuthProvider: MockPhoneAuthProvider,
    linkWithPhoneNumber: (...args: unknown[]) => linkWithPhoneNumberMock(...args),
    updatePhoneNumber: (...args: unknown[]) => updatePhoneNumberMock(...args),
  };
});

import {
  createFirebasePhoneVerifier,
  phoneVerificationErrorMessage,
} from "@/lib/phone-verification-client";

interface MockUserOptions {
  phoneNumber?: string | null;
  isAnonymous?: boolean;
  providerData?: Array<{ providerId: string; phoneNumber?: string | null }>;
  getIdToken?: ReturnType<typeof vi.fn>;
  reload?: ReturnType<typeof vi.fn>;
}

function makeMockUser(options: MockUserOptions = {}): User {
  const getIdToken = options.getIdToken ?? vi.fn().mockResolvedValue("fresh-id-token");
  return {
    uid: "user-123",
    isAnonymous: options.isAnonymous ?? false,
    phoneNumber: options.phoneNumber ?? null,
    providerData: options.providerData ?? [],
    getIdToken,
    reload: options.reload ?? vi.fn().mockResolvedValue(undefined),
  } as unknown as User;
}

describe("phoneVerificationErrorMessage", () => {
  it.each([
    [
      "auth/invalid-verification-code",
      "That code didn't match. Check the text and try again.",
    ],
    [
      "auth/credential-already-in-use",
      "That number is already on another LotFoundry account.",
    ],
    [
      "auth/account-exists-with-different-credential",
      "That number is already on another LotFoundry account.",
    ],
  ])("maps %s to the required copy", (code, expected) => {
    expect(phoneVerificationErrorMessage({ code })).toBe(expected);
  });

  it.each([
    "auth/invalid-verification-code",
    "auth/code-expired",
    "auth/too-many-requests",
    "auth/credential-already-in-use",
    "auth/account-exists-with-different-credential",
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
    mockAuthState.currentUser = null;
    host = document.createElement("div");
    host.id = "partner-phone-recaptcha";
    document.body.appendChild(host);
  });

  afterEach(() => {
    host.remove();
  });

  it("links a new phone number and refreshes the ID token after confirmation", async () => {
    const callOrder: string[] = [];
    const getIdToken = vi.fn().mockImplementation(async () => {
      callOrder.push("getIdToken");
      return "refreshed-token";
    });
    const user = makeMockUser({ getIdToken });
    mockAuthState.currentUser = user;

    const confirm = vi.fn().mockImplementation(async () => {
      callOrder.push("confirm");
      return { user } as unknown as UserCredential;
    });
    linkWithPhoneNumberMock.mockResolvedValue({
      verificationId: "ver-1",
      confirm,
    } as unknown as ConfirmationResult);

    const verifier = createFirebasePhoneVerifier("partner-phone-recaptcha");
    await expect(verifier.sendCode("+14155550123")).resolves.toEqual({ alreadyVerified: false });

    // A fresh child of the container, never the container itself.
    const [, element, options] = recaptchaConstructorMock.mock.calls[0];
    expect(element).toBeInstanceOf(HTMLDivElement);
    expect((element as HTMLElement).parentElement).toBe(host);
    expect(options).toEqual({ size: "invisible" });
    expect(linkWithPhoneNumberMock).toHaveBeenCalledWith(
      user,
      "+14155550123",
      expect.objectContaining({ clear: recaptchaClearMock }),
    );
    expect(verifyPhoneNumberMock).not.toHaveBeenCalled();
    expect(getIdToken).not.toHaveBeenCalled();

    const verified = await verifier.confirmCode("123456");
    expect(verified).toBe("+14155550123");
    expect(confirm).toHaveBeenCalledWith("123456");
    expect(getIdToken).toHaveBeenCalledWith(true);
    expect(callOrder).toEqual(["confirm", "getIdToken"]);
    expect(recaptchaClearMock).toHaveBeenCalledTimes(1);
  });

  it("uses verifyPhoneNumber and updatePhoneNumber when the user has a different phone number", async () => {
    const callOrder: string[] = [];
    const getIdToken = vi.fn().mockImplementation(async () => {
      callOrder.push("getIdToken");
      return "refreshed-token";
    });
    const user = makeMockUser({
      phoneNumber: "+14155550100",
      providerData: [{ providerId: "phone", phoneNumber: "+14155550100" }],
      getIdToken,
    });
    mockAuthState.currentUser = user;

    const fakeCredential = { providerId: "phone" } as unknown as PhoneAuthCredential;
    verifyPhoneNumberMock.mockResolvedValue("verification-id-2");
    phoneCredentialStaticMock.mockReturnValue(fakeCredential);
    updatePhoneNumberMock.mockImplementation(async () => {
      callOrder.push("updatePhoneNumber");
    });

    const verifier = createFirebasePhoneVerifier("partner-phone-recaptcha");
    await verifier.sendCode("+14155550199");

    expect(linkWithPhoneNumberMock).not.toHaveBeenCalled();
    expect(phoneAuthProviderConstructorMock).toHaveBeenCalledWith(mockAuthState);
    expect(verifyPhoneNumberMock).toHaveBeenCalledWith(
      "+14155550199",
      expect.objectContaining({ clear: recaptchaClearMock }),
    );

    const verified = await verifier.confirmCode("654321");
    expect(verified).toBe("+14155550199");
    expect(phoneCredentialStaticMock).toHaveBeenCalledWith("verification-id-2", "654321");
    expect(updatePhoneNumberMock).toHaveBeenCalledWith(user, fakeCredential);
    expect(getIdToken).toHaveBeenCalledWith(true);
    expect(callOrder).toEqual(["updatePhoneNumber", "getIdToken"]);
  });

  it("reports an already-verified number without texting, and takes no code for it", async () => {
    const getIdToken = vi.fn().mockResolvedValue("refreshed-token");
    mockAuthState.currentUser = makeMockUser({
      phoneNumber: "+14155550123",
      getIdToken,
    });

    const verifier = createFirebasePhoneVerifier("partner-phone-recaptcha");
    await expect(verifier.sendCode("+14155550123")).resolves.toEqual({ alreadyVerified: true });

    expect(recaptchaConstructorMock).not.toHaveBeenCalled();
    expect(linkWithPhoneNumberMock).not.toHaveBeenCalled();
    expect(verifyPhoneNumberMock).not.toHaveBeenCalled();
    expect(getIdToken).toHaveBeenCalledWith(true);
    await expect(verifier.confirmCode("000000")).rejects.toThrow(/request a verification code/i);
  });

  it("reloads the account first, so a number added in another tab is seen", async () => {
    const user = makeMockUser();
    (user as unknown as { reload: () => Promise<void> }).reload = vi.fn(async () => {
      Object.assign(user, { phoneNumber: "+14155550123" });
    });
    mockAuthState.currentUser = user;

    const verifier = createFirebasePhoneVerifier("partner-phone-recaptcha");
    await expect(verifier.sendCode("+14155550123")).resolves.toEqual({ alreadyVerified: true });
    expect(linkWithPhoneNumberMock).not.toHaveBeenCalled();
  });

  it("renders each send into its own element and removes the old one, so a resend works", async () => {
    mockAuthState.currentUser = makeMockUser();
    linkWithPhoneNumberMock.mockResolvedValue({ confirm: vi.fn() } as unknown as ConfirmationResult);

    const verifier = createFirebasePhoneVerifier("partner-phone-recaptcha");
    await verifier.sendCode("+14155550123");
    const first = recaptchaConstructorMock.mock.calls[0][1] as HTMLElement;
    await verifier.sendCode("+14155550123");
    const second = recaptchaConstructorMock.mock.calls[1][1] as HTMLElement;

    expect(second).not.toBe(first);
    expect(first.isConnected).toBe(false);
    expect(host.children).toHaveLength(1);
    expect(host.firstElementChild).toBe(second);
    expect(recaptchaClearMock).toHaveBeenCalledTimes(1);
  });

  it("drops a send that a reset overtook, and its failure leaves the newer widget alone", async () => {
    mockAuthState.currentUser = makeMockUser();
    let rejectFirst!: (reason: unknown) => void;
    linkWithPhoneNumberMock
      .mockImplementationOnce(() => new Promise((_, reject) => { rejectFirst = reject; }))
      .mockResolvedValueOnce({ confirm: vi.fn().mockResolvedValue({}) } as unknown as ConfirmationResult);

    const verifier = createFirebasePhoneVerifier("partner-phone-recaptcha");
    const firstSend = verifier.sendCode("+14155550123");
    await vi.waitFor(() => expect(linkWithPhoneNumberMock).toHaveBeenCalledTimes(1));
    await verifier.sendCode("+14155550199");
    recaptchaClearMock.mockClear();

    rejectFirst({ code: "auth/captcha-check-failed" });
    await expect(firstSend).rejects.toEqual({ code: "auth/captcha-check-failed" });
    expect(recaptchaClearMock).not.toHaveBeenCalled();
    await expect(verifier.confirmCode("123456")).resolves.toBe("+14155550199");
  });

  it("spends the pending code once the number is linked, even if the token refresh fails", async () => {
    const getIdToken = vi.fn().mockRejectedValueOnce(new Error("offline"));
    const user = makeMockUser({ getIdToken });
    mockAuthState.currentUser = user;
    linkWithPhoneNumberMock.mockResolvedValue({
      confirm: vi.fn().mockResolvedValue({ user }),
    } as unknown as ConfirmationResult);

    const verifier = createFirebasePhoneVerifier("partner-phone-recaptcha");
    await verifier.sendCode("+14155550123");
    await expect(verifier.confirmCode("123456")).rejects.toThrow("offline");
    await expect(verifier.confirmCode("123456")).rejects.toThrow(/request a verification code/i);
  });

  it("does not refresh the token when code confirmation fails and keeps pending state for retry", async () => {
    const getIdToken = vi.fn().mockResolvedValue("refreshed-token");
    const user = makeMockUser({ getIdToken });
    mockAuthState.currentUser = user;

    const confirm = vi
      .fn()
      .mockRejectedValueOnce({ code: "auth/invalid-verification-code" })
      .mockResolvedValueOnce({ user } as unknown as UserCredential);
    linkWithPhoneNumberMock.mockResolvedValue({
      verificationId: "ver-retry",
      confirm,
    } as unknown as ConfirmationResult);

    const verifier = createFirebasePhoneVerifier("partner-phone-recaptcha");
    await verifier.sendCode("+14155550123");

    await expect(verifier.confirmCode("000000")).rejects.toEqual({
      code: "auth/invalid-verification-code",
    });
    expect(getIdToken).not.toHaveBeenCalled();

    await expect(verifier.confirmCode("123456")).resolves.toBe("+14155550123");
    expect(getIdToken).toHaveBeenCalledWith(true);
  });

  it("won't confirm a code for an account other than the one that asked for it", async () => {
    const first = makeMockUser();
    mockAuthState.currentUser = first;
    const confirm = vi.fn();
    linkWithPhoneNumberMock.mockResolvedValue({ confirm } as unknown as ConfirmationResult);

    const verifier = createFirebasePhoneVerifier("partner-phone-recaptcha");
    await verifier.sendCode("+14155550123");
    mockAuthState.currentUser = { ...makeMockUser(), uid: "user-456" } as unknown as User;

    await expect(verifier.confirmCode("123456")).rejects.toThrow(/request a verification code/i);
    expect(confirm).not.toHaveBeenCalled();
    expect(updatePhoneNumberMock).not.toHaveBeenCalled();
  });

  it("throws when signed out or anonymous", async () => {
    const verifier = createFirebasePhoneVerifier("partner-phone-recaptcha");

    mockAuthState.currentUser = null;
    await expect(verifier.sendCode("+14155550123")).rejects.toThrow(/sign in/i);
    await expect(verifier.confirmCode("123456")).rejects.toThrow(/sign in/i);

    mockAuthState.currentUser = makeMockUser({ isAnonymous: true });
    await expect(verifier.sendCode("+14155550123")).rejects.toThrow(/sign in/i);
    await expect(verifier.confirmCode("123456")).rejects.toThrow(/sign in/i);
  });

  it("clears the reCAPTCHA widget and pending confirmation on reset", async () => {
    mockAuthState.currentUser = makeMockUser();
    linkWithPhoneNumberMock.mockResolvedValue({
      verificationId: "ver-reset",
      confirm: vi.fn(),
    } as unknown as ConfirmationResult);

    const verifier = createFirebasePhoneVerifier("partner-phone-recaptcha");
    await verifier.sendCode("+14155550123");
    verifier.reset();

    expect(recaptchaClearMock).toHaveBeenCalledTimes(1);
    await expect(verifier.confirmCode("123456")).rejects.toThrow(/request a verification code/i);
  });
});
