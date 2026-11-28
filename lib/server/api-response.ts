import { NextResponse } from "next/server";

/**
 * Machine-readable API error codes paired additively with the human-readable
 * `error` string so existing clients reading `data.error` stay compatible while
 * new callers can branch on `data.code` without parsing prose.
 */
export type ApiErrorCode =
  | "INVALID_REQUEST"
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "GONE"
  | "PAYLOAD_TOO_LARGE"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR"
  | "NOT_IMPLEMENTED"
  | "UPSTREAM_ERROR"
  | "SERVICE_UNAVAILABLE";

export interface ApiErrorBody {
  error: string;
  code: ApiErrorCode;
  details?: unknown;
}

const DEFAULT_CODE_BY_STATUS: Record<number, ApiErrorCode> = {
  400: "INVALID_REQUEST",
  401: "UNAUTHORIZED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  409: "CONFLICT",
  410: "GONE",
  413: "PAYLOAD_TOO_LARGE",
  422: "VALIDATION_ERROR",
  429: "RATE_LIMITED",
  500: "INTERNAL_ERROR",
  501: "NOT_IMPLEMENTED",
  502: "UPSTREAM_ERROR",
  503: "SERVICE_UNAVAILABLE",
};

/**
 * Create a standardized JSON error response while preserving the legacy
 * top-level `error` string field.
 */
export function apiError(
  message: string,
  status: number,
  options?: {
    code?: ApiErrorCode;
    details?: unknown;
    headers?: HeadersInit;
  },
): NextResponse<ApiErrorBody> {
  const code = options?.code ?? DEFAULT_CODE_BY_STATUS[status] ?? "INTERNAL_ERROR";
  const body: ApiErrorBody = {
    error: message,
    code,
    ...(options?.details !== undefined ? { details: options.details } : {}),
  };
  return NextResponse.json(body, {
    status,
    ...(options?.headers ? { headers: options.headers } : {}),
  });
}
