import { describe, expect, it } from "vitest";
import { apiError } from "./api-response";

describe("apiError", () => {
  it("preserves top-level error string and derives a machine-readable code from HTTP status", async () => {
    const res = apiError("Missing requestId", 400);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: "Missing requestId",
      code: "INVALID_REQUEST",
    });
  });

  it("supports custom codes, details, and headers", async () => {
    const res = apiError("Too many requests", 429, {
      code: "RATE_LIMITED",
      details: { retryAfter: 30 },
      headers: { "Retry-After": "30" },
    });
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("30");
    expect(await res.json()).toEqual({
      error: "Too many requests",
      code: "RATE_LIMITED",
      details: { retryAfter: 30 },
    });
  });

  it("falls back to INTERNAL_ERROR for unmapped status codes", async () => {
    const res = apiError("Teapot", 418);
    expect(res.status).toBe(418);
    expect(await res.json()).toEqual({
      error: "Teapot",
      code: "INTERNAL_ERROR",
    });
  });
});
