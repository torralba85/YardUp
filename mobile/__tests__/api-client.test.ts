import { describe, expect, jest, test } from "@jest/globals";
import {
  ApiClientError,
  DEFAULT_API_BASE_URL,
  createLotFoundryApiClient,
  type FetchLike,
} from "../lib/api-client";

function mockResponse(
  body: unknown,
  init: { status?: number; headers?: Record<string, string> } = {},
): Response {
  const status = init.status ?? 200;
  const headerEntries: [string, string][] = Object.entries(
    init.headers ?? {},
  ).map(([k, v]) => [k.toLowerCase(), v]);
  const headerMap = new Map<string, string>(headerEntries);
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => (body === undefined ? "" : JSON.stringify(body)),
    headers: {
      get: (name: string) => headerMap.get(name.toLowerCase()) ?? null,
    },
  } as unknown as Response;
}

describe("LotFoundryApiClient", () => {
  test("defaults to HTTPS lotfoundry.net and rejects insecure remote base URLs", () => {
    const client = createLotFoundryApiClient();
    expect(client.baseUrl).toBe(DEFAULT_API_BASE_URL);
    expect(() =>
      createLotFoundryApiClient({ baseUrl: "http://lotfoundry.net" }),
    ).toThrow("HTTPS");
    expect(
      createLotFoundryApiClient({ baseUrl: "http://10.0.2.2:3000/" }).baseUrl,
    ).toBe("http://10.0.2.2:3000");
  });

  test("omits Authorization, Origin, and Cookie headers for guest parcel lookups", async () => {
    const fetchMock = jest.fn<FetchLike>().mockResolvedValue(
      mockResponse({ address: "1234 Oak St", city: "Seattle, WA" }),
    );
    const client = createLotFoundryApiClient({
      fetchImpl: fetchMock,
      sleep: async () => {},
    });

    await client.lookupParcel({ lat: 47.65, lng: -122.31, address: "1234 Oak St" });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(
      "https://lotfoundry.net/api/parcel?lat=47.65&lng=-122.31&address=1234+Oak+St",
    );
    const headers = (init?.headers ?? {}) as Record<string, string>;
    expect(headers.Authorization).toBeUndefined();
    expect(headers.Origin).toBeUndefined();
    expect(headers.Cookie).toBeUndefined();
    // The address is in the URL; Android's OkHttp disk cache must not keep it.
    expect(headers["Cache-Control"]).toBe("no-store");
  });

  test("attaches Bearer ID token and google-play platform on purchase verification", async () => {
    const fetchMock = jest.fn<FetchLike>().mockResolvedValue(
      mockResponse({ granted: true, replay: false, grant: { id: "g1" } }),
    );
    const client = createLotFoundryApiClient({
      getIdToken: async () => "firebase-id-token-123",
      fetchImpl: fetchMock,
      sleep: async () => {},
    });

    const result = await client.verifyGooglePlayPurchase({
      productId: "com.lotfoundry.certificate.credit1",
      token: "play-purchase-token",
      certKey: "parcel-key",
    });

    expect(result.granted).toBe(true);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://lotfoundry.net/api/store/purchases/verify");
    expect(init?.method).toBe("POST");
    expect((init?.headers as Record<string, string>).Authorization).toBe(
      "Bearer firebase-id-token-123",
    );
    expect(JSON.parse(String(init?.body))).toEqual({
      platform: "google-play",
      productId: "com.lotfoundry.certificate.credit1",
      token: "play-purchase-token",
      certKey: "parcel-key",
    });
  });

  test("fails closed with 401 before network when an authenticated endpoint has no token", async () => {
    const fetchMock = jest.fn<FetchLike>();
    const client = createLotFoundryApiClient({
      getIdToken: async () => null,
      fetchImpl: fetchMock,
    });

    await expect(client.deleteAccount()).rejects.toMatchObject({
      name: "ApiClientError",
      status: 401,
      code: "AUTH_REQUIRED",
      retryable: false,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("retries transient 503 on idempotent GET and surfaces apiError envelope on failure", async () => {
    const fetchMock = jest
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        mockResponse({ error: "Busy", code: "RATE_LIMITED" }, { status: 503 }),
      )
      .mockResolvedValueOnce(
        mockResponse({ suggestions: ["1234 Oak St, Seattle, WA"] }),
      );
    const client = createLotFoundryApiClient({
      fetchImpl: fetchMock,
      maxRetries: 2,
      sleep: async () => {},
    });

    const suggestions = await client.suggestAddresses("1234 Oak");
    expect(suggestions.suggestions).toEqual(["1234 Oak St, Seattle, WA"]);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    fetchMock.mockResolvedValueOnce(
      mockResponse(
        { error: "Invalid parcel coordinates", code: "INVALID_INPUT" },
        { status: 400 },
      ),
    );
    await expect(client.geocodeAddress("bad")).rejects.toMatchObject({
      status: 400,
      code: "INVALID_INPUT",
      userMessage: "Invalid parcel coordinates",
      retryable: false,
    } satisfies Partial<ApiClientError>);
  });

  test("never auto-retries account deletion on 503", async () => {
    const fetchMock = jest
      .fn<typeof fetch>()
      .mockResolvedValue(mockResponse({ error: "Transient" }, { status: 503 }));
    const client = createLotFoundryApiClient({
      getIdToken: async () => "token",
      fetchImpl: fetchMock,
      maxRetries: 2,
      sleep: async () => {},
    });

    await expect(client.deleteAccount()).rejects.toMatchObject({
      status: 503,
      retryable: false,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test("parses aerial provider and fallback headers", async () => {
    const fetchMock = jest.fn<FetchLike>().mockResolvedValue(
      mockResponse(undefined, {
        status: 200,
        headers: {
          "X-Aerial-Provider": "esri",
          "X-Aerial-Zoom": "19",
          "X-Aerial-Attribution": "Esri",
          "X-Aerial-Fallback": "0",
        },
      }),
    );
    const client = createLotFoundryApiClient({ fetchImpl: fetchMock });

    const meta = await client.inspectAerial({ lat: 32.7157, lng: -117.1611, zoom: 19 });
    expect(meta).toEqual({
      url: "https://lotfoundry.net/api/aerial?lat=32.7157&lng=-117.1611&zoom=19",
      provider: "esri",
      zoom: 19,
      attribution: "Esri",
      fallback: false,
      fallbackReason: null,
    });
  });
  test("reports the aerial SVG placeholder the server sends when imagery fails", async () => {
    const fetchMock = jest.fn<FetchLike>().mockResolvedValue(
      mockResponse(undefined, {
        status: 200,
        headers: {
          "X-Aerial-Fallback": "true",
          "X-Aerial-Fallback-Reason": "upstream",
        },
      }),
    );
    const client = createLotFoundryApiClient({ fetchImpl: fetchMock });

    const meta = await client.inspectAerial({ lat: 32.7157, lng: -117.1611 });
    expect(meta).toEqual({
      url: "https://lotfoundry.net/api/aerial?lat=32.7157&lng=-117.1611",
      provider: null,
      zoom: null,
      attribution: null,
      fallback: true,
      fallbackReason: "upstream",
    });
  });

  test("returns the certificate-claim keys in the server's response shape", async () => {
    const fetchMock = jest.fn<FetchLike>().mockResolvedValue(
      mockResponse({ claimedCertKeys: ["lot-1"], alreadyOwnedCertKeys: ["lot-2"] }),
    );
    const client = createLotFoundryApiClient({
      fetchImpl: fetchMock,
      getIdToken: async () => "token-1",
      sleep: async () => {},
    });

    await expect(client.claimCertificates("lot-1")).resolves.toEqual({
      claimedCertKeys: ["lot-1"],
      alreadyOwnedCertKeys: ["lot-2"],
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://lotfoundry.net/api/certificates/claim");
    expect(init?.body).toBe(JSON.stringify({ certKey: "lot-1" }));
  });

  test("normalizes a certificate-claim response with missing key lists", async () => {
    const fetchMock = jest.fn<FetchLike>().mockResolvedValue(mockResponse({}));
    const client = createLotFoundryApiClient({
      fetchImpl: fetchMock,
      getIdToken: async () => "token-1",
      sleep: async () => {},
    });

    await expect(client.claimCertificates()).resolves.toEqual({
      claimedCertKeys: [],
      alreadyOwnedCertKeys: [],
    });
  });
});
