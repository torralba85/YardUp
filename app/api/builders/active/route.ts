import { NextResponse, type NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/server/api-auth";
import { apiError } from "@/lib/server/api-response";
import { getAdminDb } from "@/lib/server/firebase-admin";
import { checkRateLimit } from "@/lib/server/rate-limit";
import { isSafeDocumentId } from "@/lib/server/request-validation";
import type { BuilderDirectoryProfile, ServiceArea } from "@/lib/marketplace-types";

export const runtime = "nodejs";

const DEFAULT_PAGE_LIMIT = 50;
const MAX_PAGE_LIMIT = 100;

export interface ActiveBuildersPagination {
  limit: number;
  hasMore: boolean;
  nextCursor: string | null;
}

export interface ActiveBuildersResponse {
  builders: BuilderDirectoryProfile[];
  pagination?: ActiveBuildersPagination;
}

function publicServiceAreas(value: unknown): ServiceArea[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((area) => {
    if (
      !area ||
      typeof area !== "object"
    ) {
      return [];
    }
    const candidate = area as Record<string, unknown>;
    if (
      typeof candidate.city !== "string" ||
      typeof candidate.state !== "string" ||
      typeof candidate.key !== "string"
    ) {
      return [];
    }
    return [{ city: candidate.city, state: candidate.state, key: candidate.key }];
  });
}

/**
 * Return the minimal builder directory required for matching. This server-built
 * response deliberately excludes profile PII and billing fields.
 *
 * Supports optional cursor pagination via `?limit=1..100&cursor=<builderId>`.
 * Callers omitting both params keep receiving `{ builders }` unchanged.
 */
export async function GET(request: NextRequest) {
  const auth = await requireApiAuth(request);
  if (auth instanceof NextResponse) return auth;

  const limited = checkRateLimit(request, {
    namespace: "builders-active",
    limit: 30,
    windowMs: 60_000,
    clientKey: auth.uid,
  });
  if (limited) return limited;

  const searchParams = request.nextUrl.searchParams;
  const rawLimit = searchParams.get("limit");
  const rawCursor = searchParams.get("cursor");
  const paginated = rawLimit !== null || rawCursor !== null;

  let limit = DEFAULT_PAGE_LIMIT;
  if (rawLimit !== null) {
    const parsed = Number(rawLimit);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_PAGE_LIMIT) {
      return apiError(
        `limit must be an integer between 1 and ${MAX_PAGE_LIMIT}.`,
        400,
        { code: "VALIDATION_ERROR" },
      );
    }
    limit = parsed;
  }

  let cursor: string | undefined;
  if (rawCursor !== null) {
    if (!isSafeDocumentId(rawCursor)) {
      return apiError("Invalid cursor.", 400, { code: "VALIDATION_ERROR" });
    }
    cursor = rawCursor.trim();
  }

  try {
    const snapshot = await getAdminDb()
      .collection("builders")
      .where("active", "==", true)
      .get();

    const builders: BuilderDirectoryProfile[] = snapshot.docs.flatMap((builder) => {
      const data = builder.data();
      const companyName = typeof data.companyName === "string" ? data.companyName.trim() : "";
      const serviceAreas = publicServiceAreas(data.serviceAreas);
      if (!companyName || serviceAreas.length === 0) return [];

      return [{
        id: builder.id,
        companyName,
        serviceAreas,
        active: true,
        licensed: typeof data.licenseNumber === "string" && data.licenseNumber.trim().length > 0,
      }];
    });

    if (!paginated) {
      return NextResponse.json({ builders } satisfies ActiveBuildersResponse);
    }

    builders.sort((a, b) => a.id.localeCompare(b.id));
    const afterCursor = cursor
      ? builders.filter((builder) => builder.id.localeCompare(cursor) > 0)
      : builders;
    const page = afterCursor.slice(0, limit);
    const hasMore = afterCursor.length > limit;
    const nextCursor = hasMore && page.length > 0 ? page[page.length - 1].id : null;

    return NextResponse.json({
      builders: page,
      pagination: {
        limit,
        hasMore,
        nextCursor,
      },
    } satisfies ActiveBuildersResponse);
  } catch (error) {
    console.error("[builders/active] Failed to load active builders:", error);
    return apiError("Could not load builders. Please try again.", 500);
  }
}
