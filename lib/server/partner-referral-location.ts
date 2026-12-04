import {
  fetchCensusLocationByAddress,
  type CensusLocation,
} from "@/lib/server/census-geocode";

export type ReferralLocationStatus = "verified" | "mismatch" | "unverified";

export interface ReferralLocationCheck {
  status: ReferralLocationStatus;
  county?: string;
  state?: string;
}

export interface VerifyReferralLocationDeps {
  lookupAddress?: (address: string) => Promise<CensusLocation | null>;
}

function normalizeState(value: string): string {
  return value.trim().toUpperCase();
}

function stripCountySuffix(value: string): string {
  return value.trim().replace(/\s+county$/i, "").trim();
}

function normalizeCounty(value: string): string {
  return stripCountySuffix(value).toLowerCase();
}

interface ReferralProperty {
  address: string;
  city?: string;
  county: string;
  state: string;
  zip?: string;
}

/**
 * The one-line address the Census geocoder needs. Live parcels carry only the
 * street in `address`, with the city (sometimes "City, ST 12345"), state and
 * ZIP beside it; a street alone rarely matches.
 */
export function referralLookupAddress(property: Omit<ReferralProperty, "county">): string {
  const street = property.address.trim();
  const city = (property.city ?? "").trim();
  const state = property.state.trim().replace(/[^A-Za-z]/g, "");
  const zip = (property.zip ?? "").trim();
  const hasState = (text: string) => state !== "" && new RegExp(`\\b${state}\\b`, "i").test(text);
  // Already a full address ("123 Elm St, Pasadena, CA 91101"). A comma alone
  // isn't enough: "123 Main St, Apt 4" still needs its city, state and ZIP.
  const afterStreet = street.includes(",") ? street.slice(street.indexOf(",")) : "";
  if ((zip !== "" && street.includes(zip)) || hasState(afterStreet)) return street;
  const cityHasState = hasState(city);
  const tail = cityHasState
    ? [zip && !city.includes(zip) ? `${city} ${zip}` : city]
    : [city, [state, zip].filter(Boolean).join(" ")];
  return [street, ...tail].filter(Boolean).join(", ");
}

/**
 * Re-check a referral property's state and county against the keyless US
 * Census geocoder, using the full one-line address.
 *
 * - `"verified"` when Census returns the same state and county (case-insensitive,
 *   ignoring a trailing " County").
 * - `"mismatch"` when Census resolves the address to a different state or county.
 * - `"unverified"` on no match, missing county, timeout, or lookup error.
 */
export async function verifyReferralLocation(
  property: ReferralProperty,
  deps?: VerifyReferralLocationDeps,
): Promise<ReferralLocationCheck> {
  const lookup = deps?.lookupAddress ?? fetchCensusLocationByAddress;
  let resolved: CensusLocation | null;
  try {
    resolved = await lookup(referralLookupAddress(property));
  } catch {
    return { status: "unverified" };
  }
  if (!resolved) return { status: "unverified" };

  const resolvedState = normalizeState(resolved.state);
  const resolvedCounty = resolved.county ? stripCountySuffix(resolved.county) : "";
  if (!resolvedState) return { status: "unverified" };

  if (resolvedState !== normalizeState(property.state)) {
    return {
      status: "mismatch",
      state: resolvedState,
      ...(resolvedCounty ? { county: resolvedCounty } : {}),
    };
  }
  if (!resolvedCounty) {
    return { status: "unverified", state: resolvedState };
  }

  const countyMatches = normalizeCounty(resolvedCounty) === normalizeCounty(property.county);
  return {
    status: countyMatches ? "verified" : "mismatch",
    county: resolvedCounty,
    state: resolvedState,
  };
}
