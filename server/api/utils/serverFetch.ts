import type { H3Event } from "h3";
import type { NitroFetchOptions, NitroFetchRequest } from "nitropack";
import AuthService from "~~/server/service/AuthService.js";
import { upstreamErrorOf } from "~~/server/utils/proxyError";
import { codeForStatus } from "~~/server/utils/requestLog.js";
import { currentRequest, logger } from "./logger.js";

/**
 * The one way of the storefront to the API, and to Keycloak (log standard,
 * ECCdigital/tickets#1455). Every call
 *
 * - carries the id of the request being served as `x-request-id`;
 * - gives up after 30 s;
 * - writes its own line `api.call` `failed` on error only when nobody
 *   answers: `backend_unreachable` (the BFF answers 502) or
 *   `backend_timeout` (504);
 * - hands an error answer of the API to the request line: its `code` becomes
 *   the line's `err_code`, on info. A route never logs an API error itself.
 *
 * `apiFetch` behaves like `$fetch` otherwise and throws its errors; a route
 * that reads `error.response?.status` passes 502 and 504 on as they are.
 */

type Options = NitroFetchOptions<NitroFetchRequest>;

/** How long the storefront waits for the API, or for Keycloak. */
export const API_TIMEOUT_MS = 30_000;

type Unavailable = "backend_unreachable" | "backend_timeout";

/**
 * Nobody answered the call: thrown by `apiFetch` instead of ofetch's error.
 * Shaped like a rejected `$fetch`, so routes pass its status on.
 */
export class BackendUnavailableError extends Error {
  readonly code: Unavailable;
  readonly statusCode: 502 | 504;
  readonly status: 502 | 504;
  readonly response: { status: 502 | 504 };
  readonly data = undefined;

  constructor(code: Unavailable) {
    super(code === "backend_timeout" ? "Backend did not answer in time" : "Backend unreachable");
    this.name = "BackendUnavailableError";
    this.code = code;
    this.statusCode = code === "backend_timeout" ? 504 : 502;
    this.status = this.statusCode;
    this.response = { status: this.statusCode };
  }
}

type Rejected = {
  statusCode?: number;
  response?: { status?: number };
  data?: unknown;
  cause?: { cause?: { code?: string }; code?: string };
};

/** What hands on the request's id; nothing outside a request. */
function requestIdHeader(): Record<string, string> {
  const request = currentRequest();
  return request ? { "x-request-id": request.requestId } : {};
}

/** The `code` of the API's error answer, or the default code of its status. */
function apiCodeOf(status: number, data: unknown) {
  const code = (data as { code?: unknown } | null)?.code;
  return typeof code === "string" && code ? code : codeForStatus(status);
}

/** Notes the code for the request line of the request being served. */
function noteErrCode(code: string) {
  const request = currentRequest();
  if (request) request.errCode = code;
}

function logUnavailable(
  code: Unavailable,
  method: string,
  rejected: unknown,
  limitMs = API_TIMEOUT_MS,
) {
  noteErrCode(code);
  const reason = (rejected as Rejected)?.cause?.cause?.code ?? (rejected as Rejected)?.cause?.code;
  logger.error(
    {
      log_event: "api.call",
      result: "failed",
      http_method: method,
      err_code: code,
      err_message:
        code === "backend_timeout"
          ? `No answer within ${limitMs} ms`
          : `No connection${reason ? ` (${reason})` : ""}`,
    },
    code === "backend_timeout" ? "API did not answer in time" : "API unreachable",
  );
}

/**
 * One call through `fetch` (`$fetch` or `$fetch.raw`) with the request's id
 * and the timeout. `notesError` hands an error answer to the request line;
 * Keycloak's errors are not the API's and do not.
 */
async function call<T>(
  fetch: (url: string, options: Options) => Promise<T>,
  url: string,
  options: Options,
  notesError: boolean,
): Promise<T> {
  // A caller may wait less than 30 s, never more.
  const { timeout: wanted, ...rest } = options;
  const limit = Math.min(wanted || API_TIMEOUT_MS, API_TIMEOUT_MS);
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), limit);
  const own = options.signal ?? undefined;
  const method = String(options.method ?? "GET").toUpperCase();

  try {
    return await fetch(url, {
      ...rest,
      headers: { ...(options.headers as Record<string, string>), ...requestIdHeader() },
      signal: own ? AbortSignal.any([own, timeout.signal]) : timeout.signal,
    });
  } catch (rejected) {
    const status = (rejected as Rejected)?.statusCode ?? (rejected as Rejected)?.response?.status;
    if (typeof status === "number") {
      if (notesError && status >= 400) noteErrCode(apiCodeOf(status, (rejected as Rejected).data));
      throw rejected;
    }
    // The caller gave up itself: its decision, not a failed call.
    if (own?.aborted) throw rejected;
    const code: Unavailable = timeout.signal.aborted ? "backend_timeout" : "backend_unreachable";
    logUnavailable(code, method, rejected, limit);
    throw new BackendUnavailableError(code);
  } finally {
    clearTimeout(timer);
  }
}

function apiUrl(path: string) {
  const { apiBaseUrl } = useRuntimeConfig();
  return `${apiBaseUrl}${path}`;
}

/**
 * Whether `url` is an address at the API: the configured base URL's origin.
 * Such a URL goes through the wrapper, any other host stays outside it.
 */
export function isApiUrl(url: URL | string): boolean {
  const { apiBaseUrl } = useRuntimeConfig();
  if (!apiBaseUrl) return false;
  try {
    return new URL(url, apiBaseUrl).origin === new URL(apiBaseUrl).origin;
  } catch {
    return false;
  }
}

/** `$fetch` of `path` at the API, through the wrapper. */
export function apiFetch<T = unknown>(path: string, options: Options = {}): Promise<T> {
  return call<T>($fetch as never, apiUrl(path), options, true);
}

/** `$fetch.raw` of `path` at the API, through the wrapper. */
export function apiFetchRaw<T = unknown>(path: string, options: Options = {}) {
  return call($fetch.raw as never, apiUrl(path), options, true) as ReturnType<typeof $fetch.raw<T>>;
}

/** `$fetch` of a Keycloak endpoint, through the wrapper. */
export function keycloakFetch<T = unknown>(url: string, options: Options = {}): Promise<T> {
  return call<T>($fetch as never, url, options, false);
}

/**
 * A `fetch` of `path` at the API, through the wrapper, for a body that
 * streams or a file: the answer comes back as a `Response`, an error answer
 * too.
 *
 * @param path - The path at the API, or a full URL there (see `isApiUrl`),
 *   such as a media file the API exports with its address.
 * @param options.fetchImpl - The `fetch`; for tests.
 * @param options.timeout - How long to wait in ms, at most 30 s; `true` for
 *   30 s, `false` for a body the visitor uploads, which takes as long as
 *   their connection needs.
 * @param options.ownFailure - Whether a rejection is the caller's own doing,
 *   such as a body it cut off; then it is no failed call.
 */
export async function apiFetchNative(
  path: string | URL,
  init: RequestInit = {},
  {
    fetchImpl = fetch,
    timeout = true,
    ownFailure = () => false,
  }: { fetchImpl?: typeof fetch; timeout?: boolean | number; ownFailure?: () => boolean } = {},
): Promise<Response> {
  if (path instanceof URL && !isApiUrl(path)) {
    throw new Error(`${path.origin} is not the API`);
  }
  const limit = timeout === true ? API_TIMEOUT_MS : Math.min(Number(timeout), API_TIMEOUT_MS);
  const controller = new AbortController();
  const timer = timeout === false ? undefined : setTimeout(() => controller.abort(), limit);
  const method = String(init.method ?? "GET").toUpperCase();

  try {
    const response = await fetchImpl(path instanceof URL ? path.href : apiUrl(path), {
      ...init,
      headers: { ...(init.headers as Record<string, string>), ...requestIdHeader() },
      signal: controller.signal,
    });
    if (!response.ok) {
      const data = await response.clone().json().catch(() => null);
      noteErrCode(apiCodeOf(response.status, data));
    }
    return response;
  } catch (rejected) {
    if (ownFailure()) throw rejected;
    const code: Unavailable = controller.signal.aborted ? "backend_timeout" : "backend_unreachable";
    logUnavailable(code, method, rejected, limit);
    throw new BackendUnavailableError(code);
  } finally {
    clearTimeout(timer);
  }
}

type Result<T> =
  | { data: T; error: null }
  | {
      data: null;
      error: { status: number; message: string; data?: unknown };
    };

async function backendFetch<T>(
  path: string,
  options: Options,
  token: string | null | undefined
): Promise<Result<T>> {
  try {
    const data = await apiFetch<T>(path, {
      ...options,
      headers: {
        ...options.headers,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });

    return { data, error: null };
  } catch (err) {
    // The backend's status and error body; 502 when it did not answer, 504
    // when it did not answer in time.
    return { data: null, error: upstreamErrorOf(err) };
  }
}

/**
 * Calls the backend with the session's access token. (Inside a Nitro cached
 * handler the request carries only the headers in `varies`, so no cookie and
 * no token: such a call is anonymous and never renews.)
 *
 * A `401` to a token it sent means the token has expired or is no longer
 * valid (ECCdigital/tickets#108, #109): the call renews the token and asks
 * exactly once more. When the renewal fails, the session is over, its cookies
 * are cleared and the caller gets the backend's `401`.
 */
export async function serverFetch<T>(
  event: H3Event,
  path: string,
  options: Options = {}
): Promise<Result<T>> {
  const token = getCookie(event, "access-token");
  const result = await backendFetch<T>(path, options, token);
  if (!token || result.error?.status !== 401) return result;

  const renewedToken = await AuthService.renewAccessToken(event);
  if (!renewedToken) return result;
  return backendFetch<T>(path, options, renewedToken);
}
