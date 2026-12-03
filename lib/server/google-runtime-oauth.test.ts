import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getRuntimeOAuthHeaders,
  resetRuntimeOAuthCache,
} from "./google-runtime-oauth";

beforeEach(() => {
  resetRuntimeOAuthCache();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("getRuntimeOAuthHeaders", () => {
  it("fetches and caches the metadata access token across calls", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ access_token: "tok-1", expires_in: 600 }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const first = await getRuntimeOAuthHeaders("yardup-2026");
    const second = await getRuntimeOAuthHeaders("yardup-2026");

    expect(first).toEqual({
      Authorization: "Bearer tok-1",
      "X-Goog-User-Project": "yardup-2026",
    });
    expect(second).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("throws when metadata endpoint returns non-OK or missing access_token", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce({ ok: false, status: 503 }),
    );
    await expect(getRuntimeOAuthHeaders("yardup-2026")).rejects.toThrow(/503/);

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({}),
      }),
    );
    await expect(getRuntimeOAuthHeaders("yardup-2026")).rejects.toThrow(
      /no access token/i,
    );
  });
});
