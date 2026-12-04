import { ApiClientError, type AddressSuggestions, type AddressValidateRequestBody } from "../api-client";
import {
  ValidationAction,
  enrichStreetAddress,
  type AddressValidationResult,
  type GeocodeResult,
  type LiveParcelData,
} from "../shared-core";
import { sanitizeUserCopy } from "./feasibility-presentation";

export type ParcelLookupErrorKind =
  | "offline"
  | "not-found"
  | "rate-limited"
  | "auth-required"
  | "generic";

export interface GeocodedFallbackLocation {
  lat: number;
  lng: number;
  formattedAddress: string;
}

export class ParcelLookupError extends Error {
  constructor(
    message: string,
    public readonly kind: ParcelLookupErrorKind,
    public readonly userMessage: string,
    public readonly retryable: boolean,
    /** Set when geocoding succeeded but parcel records were unavailable. */
    public readonly geocodedFallback?: GeocodedFallbackLocation,
  ) {
    super(message);
    this.name = "ParcelLookupError";
  }
}

export interface ParcelLookupApi {
  suggestAddresses(query: string, signal?: AbortSignal): Promise<AddressSuggestions>;
  validateAddress(
    body: AddressValidateRequestBody,
    signal?: AbortSignal,
  ): Promise<AddressValidationResult>;
  geocodeAddress(query: string, signal?: AbortSignal): Promise<GeocodeResult>;
  lookupParcel(
    params: { lat: number; lng: number; address?: string },
    signal?: AbortSignal,
  ): Promise<LiveParcelData>;
}

export interface ResolveParcelOptions {
  api: ParcelLookupApi;
  query: string;
  signedIn: boolean;
  /** Place ID from an `/api/suggest` prediction, when the user picked a suggestion. */
  placeId?: string;
  signal?: AbortSignal;
}

export interface ResolveParcelResult {
  parcel: LiveParcelData;
  resolvedAddress: string;
  validation?: AddressValidationResult;
}

export function classifyLookupError(error: unknown): {
  kind: ParcelLookupErrorKind;
  userMessage: string;
  retryable: boolean;
} {
  if (error instanceof ParcelLookupError) {
    return {
      kind: error.kind,
      userMessage: error.userMessage,
      retryable: error.retryable,
    };
  }

  if (error instanceof ApiClientError) {
    if (error.code === "ABORTED") {
      return {
        kind: "generic",
        userMessage: "Lookup cancelled.",
        retryable: false,
      };
    }
    if (error.status === 0) {
      return {
        kind: "offline",
        userMessage:
          "Could not reach LotFoundry. Check your internet connection and try again.",
        retryable: true,
      };
    }
    if (error.status === 401 || error.status === 403) {
      return {
        kind: "auth-required",
        userMessage: "Sign in to check this address, or explore a sample lot.",
        retryable: false,
      };
    }
    if (error.status === 404) {
      return {
        kind: "not-found",
        userMessage:
          "We could not find that address. Check the street number, street name, city, and state.",
        retryable: false,
      };
    }
    if (error.status === 429 || error.status === 503) {
      return {
        kind: "rate-limited",
        userMessage:
          "The property lookup service is busy right now. Wait a moment and try again.",
        retryable: true,
      };
    }
    return {
      kind: "generic",
      userMessage: sanitizeUserCopy(error.userMessage),
      retryable: error.retryable,
    };
  }

  return {
    kind: "generic",
    userMessage: "Something went wrong looking up this property. Please try again.",
    retryable: true,
  };
}

function attachGeocodeReconciliation(
  parcel: LiveParcelData,
  requestedAddress: string,
  geocode: GeocodeResult,
): LiveParcelData {
  if (!geocode.match || !parcel.dataQuality) return parcel;

  const geocodeZip = geocode.match.components.zip?.slice(0, 5);
  const parcelZip = parcel.zip?.slice(0, 5);
  const reconciliationWarnings: string[] = [];

  if (geocode.match.precision === "range-interpolated") {
    reconciliationWarnings.push(
      "Address coordinates were range-interpolated along the block rather than pinned to a rooftop.",
    );
  }
  if (
    geocodeZip &&
    parcelZip &&
    /^\d{5}$/.test(geocodeZip) &&
    /^\d{5}$/.test(parcelZip) &&
    geocodeZip !== parcelZip
  ) {
    reconciliationWarnings.push(
      `Geocoded ZIP (${geocodeZip}) differs from the parcel record ZIP (${parcelZip}); confirm property location.`,
    );
  }

  return {
    ...parcel,
    dataQuality: {
      ...parcel.dataQuality,
      warnings: [...(parcel.dataQuality.warnings ?? []), ...reconciliationWarnings],
      geocode: {
        requestedAddress,
        formattedAddress: geocode.formattedAddress,
        match: geocode.match,
      },
    },
  };
}

/**
 * Orchestrate address validation, geocoding, and parcel lookup with web parity:
 *
 * - Signed-in users validate picked suggestions (`placeId`) and free-text entries
 *   via `/api/address-validate`, falling back to `/api/geocode` when coordinates
 *   are not returned.
 * - Guests skip metered `/api/address-validate` and go directly through the
 *   tokenless keyless `/api/geocode` + `/api/parcel` chain (matching web
 *   `AddressSearch.tsx` and `acquireLiveParcel`).
 * - When geocoding succeeds but `/api/parcel` fails, the thrown
 *   `ParcelLookupError` carries `geocodedFallback` so the UI can offer an
 *   estimated-parcel preview via `buildEstimatedParcel`.
 */
export async function resolveParcelFromAddress(
  options: ResolveParcelOptions,
): Promise<ResolveParcelResult> {
  const trimmed = options.query.trim();
  if (!trimmed) {
    throw new ParcelLookupError(
      "Empty address query",
      "not-found",
      "Enter a street address with city and state to check a lot.",
      false,
    );
  }

  let validation: AddressValidationResult | undefined;
  let coords: { lat: number; lng: number } | undefined;
  let formattedAddress = trimmed;
  let geocode: GeocodeResult | undefined;

  if (options.signedIn && (options.placeId || trimmed.length >= 5)) {
    try {
      validation = await options.api.validateAddress(
        options.placeId
          ? { placeId: options.placeId, address: trimmed }
          : { address: trimmed },
        options.signal,
      );
      // Only a confirmed match may supply the coordinates. CONFIRM means Places matched a
      // different house number (100 Oak St -> 102 Oak St); the web never swaps that in
      // without an explicit "Use standardized" tap, so fall through to geocoding the
      // user's own text. ADD_SUBPREMISES is the same parcel, missing only a unit.
      if (
        validation.location &&
        Number.isFinite(validation.location.lat) &&
        Number.isFinite(validation.location.lng) &&
        validation.deliverable &&
        (validation.action === ValidationAction.ACCEPT ||
          validation.action === ValidationAction.ADD_SUBPREMISES)
      ) {
        coords = validation.location;
        formattedAddress = validation.formattedAddress || trimmed;
      }
    } catch (err) {
      if (err instanceof ApiClientError && err.code === "ABORTED") {
        throw err;
      }
      // Validation is advisory; fall back to /api/geocode below.
    }
  }

  if (!coords) {
    try {
      geocode = await options.api.geocodeAddress(trimmed, options.signal);
    } catch (err) {
      if (err instanceof ApiClientError && err.code === "ABORTED") {
        throw err;
      }
      const classified = classifyLookupError(err);
      throw new ParcelLookupError(
        err instanceof Error ? err.message : "Geocode failed",
        classified.kind,
        classified.userMessage,
        classified.retryable,
      );
    }
    coords = { lat: geocode.lat, lng: geocode.lng };
    formattedAddress = enrichStreetAddress(trimmed, geocode.formattedAddress);
  }

  try {
    let parcel = await options.api.lookupParcel(
      {
        lat: coords.lat,
        lng: coords.lng,
        address: formattedAddress,
      },
      options.signal,
    );
    if (geocode) {
      parcel = attachGeocodeReconciliation(parcel, trimmed, geocode);
    }
    const resolvedAddress = parcel.city
      ? `${parcel.address}, ${parcel.city}`
      : parcel.address || formattedAddress;
    return {
      parcel,
      resolvedAddress,
      validation,
    };
  } catch (err) {
    if (err instanceof ApiClientError && err.code === "ABORTED") {
      throw err;
    }
    const classified = classifyLookupError(err);
    throw new ParcelLookupError(
      err instanceof Error ? err.message : "Parcel lookup failed",
      classified.kind,
      classified.userMessage,
      classified.retryable,
      {
        lat: coords.lat,
        lng: coords.lng,
        formattedAddress,
      },
    );
  }
}
