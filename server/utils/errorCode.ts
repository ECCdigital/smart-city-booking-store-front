/**
 * The `err_code` of an error after the log standard (ECCdigital/tickets#1419),
 * for the API wrapper, the request line and `auth.sso`.
 */

/**
 * A rejection as the storefront meets it: a failed `$fetch` (its status and
 * the error body in `data`), an H3 error or the wrapper's
 * `BackendUnavailableError`.
 */
export type FailedCall = {
  statusCode?: number;
  status?: number;
  response?: { status?: number };
  data?: unknown;
  cause?: { cause?: { code?: string }; code?: string };
};

/** The HTTP status `error` brings with it, or `undefined` for none. */
export function statusOfError(error: unknown): number | undefined {
  const failed = (error ?? {}) as FailedCall;
  const status = failed.statusCode ?? failed.status ?? failed.response?.status;
  return typeof status === "number" ? status : undefined;
}

/**
 * `err_code` of a status that comes without a code, after the default codes
 * of the REST API's error classes.
 */
const CODE_BY_STATUS: Record<number, string> = {
  400: "bad_request",
  401: "unauthorized",
  403: "forbidden",
  404: "not_found",
  405: "method_not_allowed",
  409: "conflict",
  413: "payload_too_large",
  429: "too_many_requests",
  500: "internal_error",
  502: "backend_unreachable",
  504: "backend_timeout",
};

export function codeForStatus(status: number): string {
  return CODE_BY_STATUS[status] || `http_${status}`;
}
