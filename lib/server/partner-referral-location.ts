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

/**
 * Re-check a referral property's state and county against the keyless US
 * Census geocoder by street address alone.
 *
 * - `"verified"` when Census returns the same state and county (case-insensitive,
 *   ignoring a trailing " County").
 * - `"mismatch"` when Census resolves the address to a different state or county.
 * - `"unverified"` on no match, missing county, timeout, or lookup error.
 */
export async function verifyReferralLocation(
  property: { address: string; county: string; state: string },
  deps?: VerifyReferralLocationDeps,
): Promise<ReferralLocationCheck> {
  const lookup = deps?.lookupAddress ?? fetchCensusLocationByAddress;
  let resolved: CensusLocation | null;
  try {
    resolved = await lookup(property.address);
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
