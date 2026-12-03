import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({
  verifyIdToken: vi.fn(),
}));

vi.mock("firebase-admin/app", () => ({
  getApps: () => [{}],
  initializeApp: vi.fn(),
}));

vi.mock("firebase-admin/auth", () => ({
  getAuth: () => ({ verifyIdToken: mocks.verifyIdToken }),
}));

import { requireApiAuth } from "./api-auth";

function request(authorization?: string): NextRequest {
  return new NextRequest("http://localhost/api/test", {
    method: "POST",
    headers: authorization ? { authorization } : {},
  });
}

describe("requireApiAuth", () => {
  beforeEach(() => {
    // The test-mode bypass would short-circuit verification entirely.
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("LOTFOUNDRY_ALLOW_PUBLIC_API", "");
    mocks.verifyIdToken.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns the uid and verified email from the decoded ID token", async () => {
    mocks.verifyIdToken.mockResolvedValue({
      uid: "user-1",
      email: "owner@example.com",
      email_verified: true,
    });

    await expect(requireApiAuth(request("Bearer good-token"))).resolves.toEqual({
      uid: "user-1",
      email: "owner@example.com",
      emailVerified: true,
    });
    expect(mocks.verifyIdToken).toHaveBeenCalledWith("good-token");
  });

  it("reports an unverified email as unverified", async () => {
    mocks.verifyIdToken.mockResolvedValue({
      uid: "user-1",
      email: "owner@example.com",
      email_verified: false,
    });

    await expect(requireApiAuth(request("Bearer good-token"))).resolves.toEqual({
      uid: "user-1",
      email: "owner@example.com",
      emailVerified: false,
    });
  });

  it("omits email for accounts without one", async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: "user-1" });

    await expect(requireApiAuth(request("Bearer good-token"))).resolves.toEqual({
      uid: "user-1",
    });
  });

  it("returns phoneNumber from the decoded token's phone_number claim", async () => {
    mocks.verifyIdToken.mockResolvedValue({
      uid: "user-1",
      email: "owner@example.com",
      email_verified: true,
      phone_number: "+14196696663",
    });

    await expect(requireApiAuth(request("Bearer good-token"))).resolves.toEqual({
      uid: "user-1",
      email: "owner@example.com",
      emailVerified: true,
      phoneNumber: "+14196696663",
    });

    mocks.verifyIdToken.mockResolvedValue({
      uid: "phone-only",
      phone_number: "+16265550100",
    });

    await expect(requireApiAuth(request("Bearer good-token"))).resolves.toEqual({
      uid: "phone-only",
      phoneNumber: "+16265550100",
    });
  });

  it("401s without a bearer token", async () => {
    const result = await requireApiAuth(request());

    expect(result).toBeInstanceOf(NextResponse);
    expect((result as NextResponse).status).toBe(401);
    expect(mocks.verifyIdToken).not.toHaveBeenCalled();
  });

  it("401s when the token fails verification", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    mocks.verifyIdToken.mockRejectedValue(new Error("bad signature"));

    const result = await requireApiAuth(request("Bearer forged"));

    expect(result).toBeInstanceOf(NextResponse);
    expect((result as NextResponse).status).toBe(401);
  });

  it("403s on anonymous tokens unless allowAnonymous is enabled", async () => {
    mocks.verifyIdToken.mockResolvedValue({
      uid: "anon-1",
      firebase: { sign_in_provider: "anonymous" },
    });

    const denied = await requireApiAuth(request("Bearer anon-token"));
    expect(denied).toBeInstanceOf(NextResponse);
    expect((denied as NextResponse).status).toBe(403);

    await expect(
      requireApiAuth(request("Bearer anon-token"), { allowAnonymous: true }),
    ).resolves.toEqual({
      uid: "anon-1",
      isAnonymous: true,
    });
  });
});
