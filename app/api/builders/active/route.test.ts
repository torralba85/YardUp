import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { resetRateLimitBuckets } from "@/lib/server/rate-limit";

const mocks = vi.hoisted(() => ({
  requireApiAuth: vi.fn(),
  get: vi.fn(),
  where: vi.fn(),
  collection: vi.fn(),
}));

vi.mock("@/lib/server/api-auth", () => ({
  requireApiAuth: (...args: unknown[]) => mocks.requireApiAuth(...args),
}));

vi.mock("@/lib/server/firebase-admin", () => ({
  getAdminDb: () => ({ collection: mocks.collection }),
}));

import { GET } from "./route";

describe("GET /api/builders/active", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimitBuckets();
    mocks.requireApiAuth.mockResolvedValue({ uid: "homeowner-1" });
    mocks.collection.mockReturnValue({ where: mocks.where });
    mocks.where.mockReturnValue({ get: mocks.get });
  });

  it("returns only the redacted directory fields", async () => {
    mocks.get.mockResolvedValue({
      docs: [
        {
          id: "builder-1",
          data: () => ({
            companyName: "Cascade ADU Co",
            active: true,
            serviceAreas: [{ city: "Seattle", state: "WA", key: "seattle-wa" }],
            licenseNumber: "CCB-123",
            contactEmail: "private@example.com",
            phone: "555-0100",
            credits: 9,
          }),
        },
      ],
    });

    const response = await GET(new NextRequest("http://localhost/api/builders/active"));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      builders: [
        {
          id: "builder-1",
          companyName: "Cascade ADU Co",
          active: true,
          licensed: true,
          serviceAreas: [{ city: "Seattle", state: "WA", key: "seattle-wa" }],
        },
      ],
    });
  });

  it("does not query Firestore when authentication fails", async () => {
    mocks.requireApiAuth.mockResolvedValue(
      NextResponse.json({ error: "Authentication required" }, { status: 401 }),
    );

    const response = await GET(new NextRequest("http://localhost/api/builders/active"));

    expect(response.status).toBe(401);
    expect(mocks.collection).not.toHaveBeenCalled();
  });

  it("supports optional cursor pagination when limit or cursor is provided", async () => {
    mocks.get.mockResolvedValue({
      docs: [
        {
          id: "builder-c",
          data: () => ({
            companyName: "C Builders",
            active: true,
            serviceAreas: [{ city: "Seattle", state: "WA", key: "seattle-wa" }],
          }),
        },
        {
          id: "builder-a",
          data: () => ({
            companyName: "A Builders",
            active: true,
            serviceAreas: [{ city: "Seattle", state: "WA", key: "seattle-wa" }],
          }),
        },
        {
          id: "builder-b",
          data: () => ({
            companyName: "B Builders",
            active: true,
            serviceAreas: [{ city: "Seattle", state: "WA", key: "seattle-wa" }],
          }),
        },
      ],
    });

    const firstPage = await GET(
      new NextRequest("http://localhost/api/builders/active?limit=2"),
    );
    expect(firstPage.status).toBe(200);
    expect(await firstPage.json()).toEqual({
      builders: [
        expect.objectContaining({ id: "builder-a" }),
        expect.objectContaining({ id: "builder-b" }),
      ],
      pagination: {
        limit: 2,
        hasMore: true,
        nextCursor: "builder-b",
      },
    });

    const secondPage = await GET(
      new NextRequest("http://localhost/api/builders/active?limit=2&cursor=builder-b"),
    );
    expect(secondPage.status).toBe(200);
    expect(await secondPage.json()).toEqual({
      builders: [expect.objectContaining({ id: "builder-c" })],
      pagination: {
        limit: 2,
        hasMore: false,
        nextCursor: null,
      },
    });
  });

  it("rejects invalid pagination parameters with VALIDATION_ERROR", async () => {
    const badLimit = await GET(
      new NextRequest("http://localhost/api/builders/active?limit=0"),
    );
    expect(badLimit.status).toBe(400);
    expect(await badLimit.json()).toEqual(
      expect.objectContaining({ code: "VALIDATION_ERROR" }),
    );

    const badCursor = await GET(
      new NextRequest("http://localhost/api/builders/active?cursor=bad/id"),
    );
    expect(badCursor.status).toBe(400);
    expect(await badCursor.json()).toEqual(
      expect.objectContaining({ code: "VALIDATION_ERROR" }),
    );
  });

  it("returns 500 JSON when Firestore fails", async () => {
    mocks.get.mockRejectedValueOnce(new Error("firestore unavailable"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await GET(new NextRequest("http://localhost/api/builders/active"));

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: "Could not load builders. Please try again.",
      code: "INTERNAL_ERROR",
    });
    spy.mockRestore();
  });
});
