import { type NextRequest, NextResponse } from "next/server";
import { getRuntimeOAuthHeaders } from "@/lib/server/google-runtime-oauth";
import { checkRateLimit } from "@/lib/server/rate-limit";
import { GMP_SOLUTION_ATTRIBUTION_ID } from "@/lib/address-validation";

const GOOGLE_AUTOCOMPLETE_API =
  "https://places.googleapis.com/v1/places:autocomplete";
const TIMEOUT_MS = 4000;
const MAX_QUERY_LEN = 200;
const MIN_QUERY_LEN = 3;
const MAX_SUGGESTIONS = 5;

/** Next.js route segment config: run on the Node.js runtime (not Edge). */
export const runtime = "nodejs";

export interface StructuredAddressPrediction {
  text: string;
  placeId?: string;
  types?: string[];
}

/** Shape of an `/api/suggest` response. */
export interface AddressSuggestions {
  /** Up to five US address prediction strings (empty when unavailable). */
  suggestions: string[];
  /** Optional structured predictions carrying Place IDs and types for validation. */
  predictions?: StructuredAddressPrediction[];
}

/**
 * GET /api/suggest?q={partial address}
 *
 * Returns US address predictions for a partial query so the studio's address
 * input can suggest while the user types, without exposing a browser-side
 * Places key. Uses the Cloud Function's OAuth identity against Places API
 * (New), preserving project-wide Places App Check enforcement. A dedicated
 * server key remains available for local or unenforced environments. Degrades
 * to an empty list when neither authentication path is available or the
 * provider fails, so the input can still submit a plain address search.
 */
export async function GET(request: NextRequest) {
  const limited = checkRateLimit(request, {
    limit: 120,
    namespace: "suggest",
    windowMs: 60_000,
  });
  if (limited) return limited;

  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q")?.trim().slice(0, MAX_QUERY_LEN) ?? "";
  if (q.length < MIN_QUERY_LEN) {
    return NextResponse.json({ suggestions: [] } satisfies AddressSuggestions);
  }

  // Google Maps Platform requires OAuth for server-to-server Web Service calls
  // when Places App Check enforcement is enabled. Cloud Functions exposes a
  // short-lived access token through its metadata service. Retain the dedicated
  // server key as a local/non-enforced fallback; never reuse the browser key,
  // which is HTTP-referrer restricted.
  const googleProjectId =
    process.env.GOOGLE_CLOUD_PROJECT?.trim() ||
    process.env.GCLOUD_PROJECT?.trim() ||
    "";
  const googleKey = process.env.GOOGLE_PLACES_SERVER_KEY?.trim() || process.env.GOOGLE_MAPS_API_KEY?.trim() || process.env.GOOGLE_GEOCODING_KEY?.trim() || "";
  if (!googleProjectId && !googleKey) {
    if (process.env.NODE_ENV === "development") {
      console.warn(
        "[/api/suggest] No Google runtime project or server Places key. Set GOOGLE_PLACES_SERVER_KEY for local use. NEXT_PUBLIC_GOOGLE_PLACES_KEY alone cannot power this route when it is HTTP-referrer restricted.",
      );
    }
    return NextResponse.json({ suggestions: [] } satisfies AddressSuggestions);
  }

  try {
    let authHeaders: Record<string, string> | undefined;
    if (googleProjectId) {
      try {
        authHeaders = await getRuntimeOAuthHeaders(googleProjectId);
      } catch (error) {
        console.error("[/api/suggest] runtime OAuth unavailable:", error);
      }
    }
    if (!authHeaders && googleKey) {
      authHeaders = { "X-Goog-Api-Key": googleKey };
    }
    if (!authHeaders) {
      return NextResponse.json({ suggestions: [] } satisfies AddressSuggestions);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let res: Response;
    try {
      res = await fetch(GOOGLE_AUTOCOMPLETE_API, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders,
          "X-Goog-Maps-Solution-ID": GMP_SOLUTION_ATTRIBUTION_ID,
          // Places API (New) field mask — without it some projects return empty.
          "X-Goog-FieldMask":
            "suggestions.placePrediction.placeId,suggestions.placePrediction.text,suggestions.placePrediction.types",
        },
        body: JSON.stringify({
          input: q,
          includedRegionCodes: ["us"],
          // Same address-only filter the studio's in-browser search uses —
          // "geocode" is the valid token for property addresses.
          includedPrimaryTypes: ["geocode"],
        }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(
        `Autocomplete returned ${res.status}${detail ? `: ${detail.slice(0, 200)}` : ""}`,
      );
    }

    const json = (await res.json()) as {
      suggestions?: Array<{
        placePrediction?: {
          placeId?: string;
          text?: { text?: string };
          types?: string[];
        };
      }>;
    };
    const predictions: StructuredAddressPrediction[] = [];
    for (const item of json.suggestions ?? []) {
      const text = item.placePrediction?.text?.text?.trim() ?? "";
      if (!text) continue;
      predictions.push({
        text,
        ...(item.placePrediction?.placeId
          ? { placeId: item.placePrediction.placeId }
          : {}),
        ...(item.placePrediction?.types
          ? { types: item.placePrediction.types }
          : {}),
      });
      if (predictions.length >= MAX_SUGGESTIONS) break;
    }
    const suggestions = predictions.map((p) => p.text);

    return NextResponse.json(
      { suggestions, predictions } satisfies AddressSuggestions,
      {
        headers: { "Cache-Control": "private, max-age=300" },
      },
    );
  } catch (err) {
    console.error("[/api/suggest] autocomplete failed:", err);
    return NextResponse.json({ suggestions: [] } satisfies AddressSuggestions);
  }
}

