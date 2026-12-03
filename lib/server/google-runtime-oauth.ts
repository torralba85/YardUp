const GOOGLE_METADATA_TOKEN_API =
  "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token";
const METADATA_TIMEOUT_MS = 1500;

let cachedRuntimeAccessToken:
  | { accessToken: string; expiresAt: number }
  | undefined;

/**
 * Fetch and cache a short-lived Google Cloud runtime OAuth access token from
 * the Compute/Cloud Functions metadata server, returning the headers needed
 * for Google Maps Platform Web Service requests with App Check enforcement.
 */
export async function getRuntimeOAuthHeaders(
  projectId: string,
): Promise<Record<string, string>> {
  if (
    cachedRuntimeAccessToken &&
    cachedRuntimeAccessToken.expiresAt > Date.now()
  ) {
    return {
      Authorization: `Bearer ${cachedRuntimeAccessToken.accessToken}`,
      "X-Goog-User-Project": projectId,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), METADATA_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(GOOGLE_METADATA_TOKEN_API, {
      cache: "no-store",
      headers: { "Metadata-Flavor": "Google" },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) {
    throw new Error(`Google metadata token endpoint returned ${response.status}`);
  }

  const token = (await response.json()) as {
    access_token?: string;
    expires_in?: number;
  };
  if (!token.access_token) {
    throw new Error("Google metadata token endpoint returned no access token");
  }

  const usableSeconds = Math.max(60, (token.expires_in ?? 300) - 60);
  cachedRuntimeAccessToken = {
    accessToken: token.access_token,
    expiresAt: Date.now() + usableSeconds * 1000,
  };
  return {
    Authorization: `Bearer ${token.access_token}`,
    "X-Goog-User-Project": projectId,
  };
}

/** Clear the in-memory OAuth token cache. Test-only. */
export function resetRuntimeOAuthCache(): void {
  cachedRuntimeAccessToken = undefined;
}
