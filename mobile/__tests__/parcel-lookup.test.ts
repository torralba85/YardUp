import { describe, expect, jest, test } from "@jest/globals";
import { ApiClientError } from "../lib/api-client";
import {
  ParcelLookupError,
  classifyLookupError,
  resolveParcelFromAddress,
  type ParcelLookupApi,
} from "../lib/parcel/parcel-lookup";
import {
  ValidationAction,
  buildEstimatedParcel,
  type AddressValidationResult,
  type GeocodeResult,
  type LiveParcelData,
} from "../lib/shared-core";

function makeLiveParcel(overrides: Partial<LiveParcelData> = {}): LiveParcelData {
  return {
    address: "4200 Clairemont Dr",
    city: "San Diego, CA 92117",
    lotArea: 6200,
    lotWidth: 55,
    lotLength: 112,
    existingHouseSqft: 1450,
    maxLotCoveragePercent: 50,
    setbacks: { front: 15, rear: 13, side: 4 },
    zoning: "RS-1-7",
    boundaryGeoJson: null,
    lat: 32.821,
    lng: -117.204,
    source: "county-gis",
    state: "CA",
    zip: "92117",
    county: "San Diego",
    ...overrides,
  };
}

function makeApi(overrides: Partial<ParcelLookupApi> = {}): ParcelLookupApi {
  return {
    suggestAddresses: jest.fn(async () => ({ suggestions: [], predictions: [] })),
    validateAddress: jest.fn(async (): Promise<AddressValidationResult> => ({
      status: "deliverable",
      action: ValidationAction.ACCEPT,
      deliverable: true,
      formattedAddress: "4200 Clairemont Dr, San Diego, CA 92117",
      placeId: "place-123",
      location: { lat: 32.821, lng: -117.204 },
      granularity: "PREMISE",
      components: {
        streetNumber: "4200",
        route: "Clairemont Dr",
        locality: "San Diego",
        administrativeArea: "CA",
        postalCode: "92117",
      },
      missingComponents: [],
      unconfirmedComponents: [],
      message: "Deliverable property address",
      source: "places_new",
    })),
    geocodeAddress: jest.fn(async (): Promise<GeocodeResult> => ({
      lat: 32.821,
      lng: -117.204,
      formattedAddress: "4200 Clairemont Dr, San Diego, CA 92117",
      match: {
        provider: "google",
        matchType: "ROOFTOP",
        precision: "rooftop",
        partialMatch: false,
        components: { zip: "92117" },
        evidence: {
          status: "observed",
          source: { provider: "Google", dataset: "Geocoding" },
          retrievedAt: "2026-12-03T00:00:00Z",
          confidence: "high",
          warnings: [],
        },
      },
    })),
    lookupParcel: jest.fn(async () => makeLiveParcel()),
    ...overrides,
  };
}

describe("resolveParcelFromAddress", () => {
  test("signed-in suggestion pick validates by placeId and skips redundant geocode", async () => {
    const api = makeApi();
    const res = await resolveParcelFromAddress({
      api,
      query: "4200 Clairemont Dr, San Diego, CA",
      signedIn: true,
      placeId: "place-123",
    });

    expect(api.validateAddress).toHaveBeenCalledWith(
      { placeId: "place-123", address: "4200 Clairemont Dr, San Diego, CA" },
      undefined,
    );
    expect(api.geocodeAddress).not.toHaveBeenCalled();
    expect(api.lookupParcel).toHaveBeenCalledWith(
      {
        lat: 32.821,
        lng: -117.204,
        address: "4200 Clairemont Dr, San Diego, CA 92117",
      },
      undefined,
    );
    expect(res.parcel.address).toBe("4200 Clairemont Dr");
  });

  test("never silently swaps in a different house number from a CONFIRM validation", async () => {
    // The user typed 100 Oak St; Places matched 102 Oak St (house-number mismatch).
    const api = makeApi({
      validateAddress: jest.fn(async (): Promise<AddressValidationResult> => ({
        status: "needs_confirmation",
        action: ValidationAction.CONFIRM,
        deliverable: true,
        formattedAddress: "102 Oak St, San Diego, CA 92117",
        location: { lat: 32.9, lng: -117.3 },
        granularity: "PREMISE",
        components: { streetNumber: "102", route: "Oak St" },
        missingComponents: [],
        unconfirmedComponents: ["street_number"],
        standardizedSuggestion: "102 Oak St, San Diego, CA 92117",
        message: "Confirm standardized address: 102 Oak St, San Diego, CA 92117",
        source: "places_new",
      })),
    });
    await resolveParcelFromAddress({
      api,
      query: "100 Oak St, San Diego, CA",
      signedIn: true,
    });

    // Geocodes the user's own text, not the substituted address, and never uses the
    // substituted coordinates for the parcel lookup.
    expect(api.geocodeAddress).toHaveBeenCalledWith("100 Oak St, San Diego, CA", undefined);
    const parcelCall = (api.lookupParcel as jest.Mock).mock.calls[0][0] as { lat: number };
    expect(parcelCall.lat).toBe(32.821);
  });

  test("guest lookup skips metered validateAddress and attaches geocode reconciliation warnings", async () => {
    const parcelWithQuality = makeLiveParcel({
      zip: "92111",
      dataQuality: {
        version: 1,
        fields: {} as NonNullable<LiveParcelData["dataQuality"]>["fields"],
        providerAttempts: [],
        warnings: [],
      },
    });
    const api = makeApi({
      geocodeAddress: jest.fn(async (): Promise<GeocodeResult> => ({
        lat: 32.821,
        lng: -117.204,
        formattedAddress: "Clairemont Dr, San Diego, CA 92117",
        match: {
          provider: "nominatim",
          matchType: "range",
          precision: "range-interpolated",
          partialMatch: false,
          components: { zip: "92117" },
          evidence: {
            status: "derived",
            source: { provider: "Nominatim", dataset: "OSM" },
            retrievedAt: "2026-12-03T00:00:00Z",
            confidence: "medium",
            warnings: [],
          },
        },
      })),
      lookupParcel: jest.fn(async () => parcelWithQuality),
    });

    const res = await resolveParcelFromAddress({
      api,
      query: "4200 Clairemont Dr, San Diego, CA 92117",
      signedIn: false,
    });

    expect(api.validateAddress).not.toHaveBeenCalled();
    expect(api.geocodeAddress).toHaveBeenCalledTimes(1);
    const warnings = res.parcel.dataQuality?.warnings ?? [];
    expect(warnings.some((w) => w.includes("range-interpolated"))).toBe(true);
    expect(warnings.some((w) => w.includes("Geocoded ZIP (92117) differs"))).toBe(true);
    expect(res.parcel.dataQuality?.geocode?.requestedAddress).toBe(
      "4200 Clairemont Dr, San Diego, CA 92117",
    );
  });

  test("provides geocodedFallback when geocode succeeds but parcel lookup fails", async () => {
    const api = makeApi({
      lookupParcel: jest.fn(async () => {
        throw new ApiClientError("503", 503, undefined, "Service busy", true);
      }),
    });

    let caught: unknown;
    try {
      await resolveParcelFromAddress({
        api,
        query: "4200 Clairemont Dr, San Diego, CA 92117",
        signedIn: false,
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ParcelLookupError);
    const err = caught as ParcelLookupError;
    expect(err.kind).toBe("rate-limited");
    expect(err.retryable).toBe(true);
    expect(err.geocodedFallback).toEqual({
      lat: 32.821,
      lng: -117.204,
      formattedAddress: "4200 Clairemont Dr, San Diego, CA 92117",
    });

    const estimated = buildEstimatedParcel(err.geocodedFallback!);
    expect(estimated.source).toBe("estimated");
    expect(estimated.address).toBe("4200 Clairemont Dr");
  });

  test("rejects empty queries without network calls", async () => {
    const api = makeApi();
    await expect(
      resolveParcelFromAddress({ api, query: "   ", signedIn: false }),
    ).rejects.toMatchObject({ kind: "not-found", retryable: false });
    expect(api.geocodeAddress).not.toHaveBeenCalled();
    expect(api.lookupParcel).not.toHaveBeenCalled();
  });
});

describe("classifyLookupError", () => {
  test("classifies offline, auth, not-found, and rate-limited API errors", () => {
    expect(
      classifyLookupError(new ApiClientError("net", 0, "NETWORK_ERROR", "offline", true)),
    ).toMatchObject({ kind: "offline", retryable: true });

    expect(
      classifyLookupError(new ApiClientError("unauth", 401, "AUTH_REQUIRED", "sign in", false)),
    ).toMatchObject({ kind: "auth-required", retryable: false });

    expect(
      classifyLookupError(new ApiClientError("404", 404, undefined, "not found", false)),
    ).toMatchObject({ kind: "not-found", retryable: false });

    expect(
      classifyLookupError(new ApiClientError("429", 429, undefined, "slow down", true)),
    ).toMatchObject({ kind: "rate-limited", retryable: true });
  });
});
