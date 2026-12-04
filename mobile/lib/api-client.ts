import type { AddressValidationResult } from "../../lib/address-validation";
import type { GeocodeResult } from "../../lib/geocode-api";
import type { ParcelTerrain } from "../../lib/parcel-terrain";
import type { GeoJsonPolygon, LiveParcelData } from "../../lib/parcel-types";

export const DEFAULT_API_BASE_URL = "https://lotfoundry.net";
const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_GET_RETRIES = 2;
const RETRYABLE_STATUS_CODES = new Set([408, 429, 502, 503, 504]);

export interface StructuredAddressPrediction {
  text: string;
  placeId?: string;
  types?: string[];
}

export interface AddressSuggestions {
  suggestions: string[];
  predictions?: StructuredAddressPrediction[];
}

export interface AddressValidateRequestBody {
  address?: string;
  placeId?: string;
}

export interface ParcelLookupParams {
  lat: number;
  lng: number;
  address?: string;
}

export interface AerialUrlParams {
  lat: number;
  lng: number;
  zoom?: number;
}

export interface AerialMetadata {
  url: string;
  provider: string | null;
  zoom: number | null;
  attribution: string | null;
  fallback: boolean;
  fallbackReason: string | null;
}

export interface VerifyGooglePlayPurchaseRequest {
  productId: string;
  token: string;
  certKey?: string;
}

export interface VerifyStorePurchaseResponse {
  granted: true;
  replay: boolean;
  grant: Record<string, unknown>;
}

export interface RedeemCertificatePassRequest {
  code: string;
  certKey: string;
  parcelName?: string;
  address?: string;
  city?: string;
  state?: string;
  lat?: number;
  lng?: number;
}

export interface RedeemCertificatePassResponse {
  status: "granted";
  alreadyGranted: boolean;
}

/** Mirrors `claimCertificatesByVerifiedEmail` in `lib/server/certificate-purchases.ts`. */
export interface ClaimCertificatesResponse {
  claimedCertKeys: string[];
  alreadyOwnedCertKeys: string[];
}

export interface AccountDeleteResponse {
  deleted: true;
}

export interface AccountExportResponse {
  exportedAt?: string;
  [key: string]: unknown;
}

export class ApiClientError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: string | undefined,
    public readonly userMessage: string,
    public readonly retryable: boolean,
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface LotFoundryApiClientOptions {
  baseUrl?: string;
  getIdToken?: () => Promise<string | null | undefined>;
  fetchImpl?: FetchLike;
  timeoutMs?: number;
  maxRetries?: number;
  sleep?: (ms: number) => Promise<void>;
}

interface RequestOptions {
  method: "GET" | "POST";
  path: string;
  body?: unknown;
  requireAuth?: boolean;
  idempotent?: boolean;
  signal?: AbortSignal;
}

function validateBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  const parsed = new URL(trimmed);
  const isLocal =
    parsed.hostname === "localhost" ||
    parsed.hostname === "127.0.0.1" ||
    parsed.hostname === "10.0.2.2";
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && isLocal)) {
    throw new Error("LotFoundry API baseUrl must use HTTPS.");
  }
  return trimmed;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function friendlyErrorMessage(status: number, serverMessage?: string): string {
  if (serverMessage?.trim()) return serverMessage.trim();
  if (status === 401 || status === 403) {
    return "Please sign in to continue.";
  }
  if (status === 404) {
    return "We could not find a matching record.";
  }
  if (status === 429 || status === 503) {
    return "The service is busy. Please wait a moment and try again.";
  }
  if (status === 0) {
    return "Could not reach LotFoundry. Check your connection and try again.";
  }
  return "Something went wrong. Please try again.";
}

function parseErrorEnvelope(payload: unknown): { error?: string; code?: string } {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return {};
  }
  const record = payload as Record<string, unknown>;
  return {
    error: typeof record.error === "string" ? record.error : undefined,
    code: typeof record.code === "string" ? record.code : undefined,
  };
}

export class LotFoundryApiClient {
  public readonly baseUrl: string;
  private readonly getIdToken?: () => Promise<string | null | undefined>;
  private readonly fetchImpl: FetchLike;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(options: LotFoundryApiClientOptions = {}) {
    this.baseUrl = validateBaseUrl(options.baseUrl ?? DEFAULT_API_BASE_URL);
    this.getIdToken = options.getIdToken;
    this.fetchImpl = options.fetchImpl ?? ((url, init) => fetch(url, init));
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.maxRetries = options.maxRetries ?? DEFAULT_GET_RETRIES;
    this.sleep = options.sleep ?? defaultSleep;
  }

  private async requestJson<T>(options: RequestOptions): Promise<T> {
    const token = this.getIdToken ? await this.getIdToken() : undefined;
    if (options.requireAuth && !token) {
      throw new ApiClientError(
        `Missing Firebase ID token for ${options.method} ${options.path}`,
        401,
        "AUTH_REQUIRED",
        "Please sign in to continue.",
        false,
      );
    }

    const headers: Record<string, string> = {
      Accept: "application/json",
      // React Native's Android OkHttp client keeps a disk cache, and the API marks
      // geocode/parcel answers `private, max-age=3600`. A request-side no-store keeps
      // searched addresses (in the URL) and their answers off the device.
      "Cache-Control": "no-store",
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    if (options.body !== undefined) {
      headers["Content-Type"] = "application/json";
    }

    const attempts = options.idempotent ? this.maxRetries + 1 : 1;
    let lastError: ApiClientError | undefined;

    for (let attempt = 0; attempt < attempts; attempt += 1) {
      if (attempt > 0) {
        const delayMs = 250 * 2 ** (attempt - 1);
        await this.sleep(delayMs);
      }

      const controller = new AbortController();
      const onCallerAbort = () => controller.abort();
      if (options.signal) {
        if (options.signal.aborted) {
          throw new ApiClientError(
            "Request aborted by caller",
            0,
            "ABORTED",
            "Request cancelled.",
            false,
          );
        }
        options.signal.addEventListener("abort", onCallerAbort, { once: true });
      }
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      try {
        const response = await this.fetchImpl(`${this.baseUrl}${options.path}`, {
          method: options.method,
          headers,
          body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
          signal: controller.signal,
        });

        const text = await response.text();
        let parsed: unknown = undefined;
        if (text) {
          try {
            parsed = JSON.parse(text);
          } catch {
            parsed = undefined;
          }
        }

        if (response.ok) {
          return parsed as T;
        }

        const envelope = parseErrorEnvelope(parsed);
        const retryable =
          Boolean(options.idempotent) && RETRYABLE_STATUS_CODES.has(response.status);
        lastError = new ApiClientError(
          `${options.method} ${options.path} returned ${response.status}`,
          response.status,
          envelope.code,
          friendlyErrorMessage(response.status, envelope.error),
          retryable,
        );

        if (!retryable || attempt === attempts - 1) {
          throw lastError;
        }
      } catch (err) {
        if (err instanceof ApiClientError) {
          if (!err.retryable || attempt === attempts - 1) {
            throw err;
          }
          lastError = err;
          continue;
        }

        const callerAborted = Boolean(options.signal?.aborted);
        const retryable = Boolean(options.idempotent) && !callerAborted;
        const message =
          err instanceof Error ? err.message : "Network request failed";
        lastError = new ApiClientError(
          `${options.method} ${options.path} failed: ${message}`,
          0,
          callerAborted ? "ABORTED" : "NETWORK_ERROR",
          callerAborted
            ? "Request cancelled."
            : friendlyErrorMessage(0),
          retryable,
        );
        if (!retryable || attempt === attempts - 1) {
          throw lastError;
        }
      } finally {
        clearTimeout(timer);
        if (options.signal) {
          options.signal.removeEventListener("abort", onCallerAbort);
        }
      }
    }

    throw (
      lastError ??
      new ApiClientError(
        `${options.method} ${options.path} failed`,
        0,
        "NETWORK_ERROR",
        friendlyErrorMessage(0),
        false,
      )
    );
  }

  suggestAddresses(query: string, signal?: AbortSignal): Promise<AddressSuggestions> {
    const params = new URLSearchParams({ q: query.trim() });
    return this.requestJson<AddressSuggestions>({
      method: "GET",
      path: `/api/suggest?${params.toString()}`,
      idempotent: true,
      signal,
    });
  }

  validateAddress(
    body: AddressValidateRequestBody,
    signal?: AbortSignal,
  ): Promise<AddressValidationResult> {
    return this.requestJson<AddressValidationResult>({
      method: "POST",
      path: "/api/address-validate",
      body,
      idempotent: true,
      signal,
    });
  }

  geocodeAddress(query: string, signal?: AbortSignal): Promise<GeocodeResult> {
    const params = new URLSearchParams({ q: query.trim() });
    return this.requestJson<GeocodeResult>({
      method: "GET",
      path: `/api/geocode?${params.toString()}`,
      idempotent: true,
      signal,
    });
  }

  lookupParcel(
    params: ParcelLookupParams,
    signal?: AbortSignal,
  ): Promise<LiveParcelData> {
    const query = new URLSearchParams({
      lat: String(params.lat),
      lng: String(params.lng),
    });
    if (params.address?.trim()) {
      query.set("address", params.address.trim());
    }
    return this.requestJson<LiveParcelData>({
      method: "GET",
      path: `/api/parcel?${query.toString()}`,
      idempotent: true,
      signal,
    });
  }

  fetchParcelTerrain(
    boundary: GeoJsonPolygon,
    signal?: AbortSignal,
  ): Promise<ParcelTerrain> {
    return this.requestJson<ParcelTerrain>({
      method: "POST",
      path: "/api/parcel-terrain",
      body: { boundary },
      idempotent: true,
      signal,
    });
  }

  buildAerialUrl(params: AerialUrlParams): string {
    const query = new URLSearchParams({
      lat: String(params.lat),
      lng: String(params.lng),
    });
    if (params.zoom !== undefined) {
      query.set("zoom", String(params.zoom));
    }
    return `${this.baseUrl}/api/aerial?${query.toString()}`;
  }

  async inspectAerial(
    params: AerialUrlParams,
    signal?: AbortSignal,
  ): Promise<AerialMetadata> {
    const url = this.buildAerialUrl(params);
    const response = await this.fetchImpl(url, { method: "GET", signal });
    if (!response.ok) {
      throw new ApiClientError(
        `GET /api/aerial returned ${response.status}`,
        response.status,
        undefined,
        friendlyErrorMessage(response.status),
        RETRYABLE_STATUS_CODES.has(response.status),
      );
    }
    const rawZoom = response.headers.get("X-Aerial-Zoom");
    const parsedZoom = rawZoom ? Number.parseInt(rawZoom, 10) : Number.NaN;
    return {
      url,
      provider: response.headers.get("X-Aerial-Provider"),
      zoom: Number.isFinite(parsedZoom) ? parsedZoom : null,
      attribution: response.headers.get("X-Aerial-Attribution"),
      // app/api/aerial/route.ts sends `X-Aerial-Fallback: true` with its SVG placeholder.
      fallback: response.headers.get("X-Aerial-Fallback")?.trim().toLowerCase() === "true",
      fallbackReason: response.headers.get("X-Aerial-Fallback-Reason"),
    };
  }

  verifyGooglePlayPurchase(
    request: VerifyGooglePlayPurchaseRequest,
    signal?: AbortSignal,
  ): Promise<VerifyStorePurchaseResponse> {
    return this.requestJson<VerifyStorePurchaseResponse>({
      method: "POST",
      path: "/api/store/purchases/verify",
      body: {
        platform: "google-play",
        productId: request.productId,
        token: request.token,
        ...(request.certKey ? { certKey: request.certKey } : {}),
      },
      requireAuth: true,
      idempotent: true,
      signal,
    });
  }

  redeemCertificatePass(
    request: RedeemCertificatePassRequest,
    signal?: AbortSignal,
  ): Promise<RedeemCertificatePassResponse> {
    return this.requestJson<RedeemCertificatePassResponse>({
      method: "POST",
      path: "/api/certificates/redeem",
      body: request,
      requireAuth: true,
      idempotent: true,
      signal,
    });
  }

  async claimCertificates(
    certKey?: string,
    signal?: AbortSignal,
  ): Promise<ClaimCertificatesResponse> {
    const data = await this.requestJson<Partial<ClaimCertificatesResponse> | null>({
      method: "POST",
      path: "/api/certificates/claim",
      body: certKey ? { certKey } : {},
      requireAuth: true,
      idempotent: true,
      signal,
    });
    return {
      claimedCertKeys: stringArray(data?.claimedCertKeys),
      alreadyOwnedCertKeys: stringArray(data?.alreadyOwnedCertKeys),
    };
  }

  exportAccount(signal?: AbortSignal): Promise<AccountExportResponse> {
    return this.requestJson<AccountExportResponse>({
      method: "GET",
      path: "/api/account/export",
      requireAuth: true,
      idempotent: true,
      signal,
    });
  }

  deleteAccount(signal?: AbortSignal): Promise<AccountDeleteResponse> {
    return this.requestJson<AccountDeleteResponse>({
      method: "POST",
      path: "/api/account/delete",
      requireAuth: true,
      idempotent: false,
      signal,
    });
  }
}

export function createLotFoundryApiClient(
  options?: LotFoundryApiClientOptions,
): LotFoundryApiClient {
  return new LotFoundryApiClient(options);
}
