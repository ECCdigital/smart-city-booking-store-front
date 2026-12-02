import { randomUUID } from "node:crypto";
import { isError, setResponseHeader } from "h3";
import { currentRequest, logger, runInRequest } from "~~/server/api/utils/logger.js";

/** A request slower than this writes its line even when it succeeds. */
const SLOW_REQUEST_MS = 2000;

/**
 * `err_code` of a status that comes without a code, after the default codes
 * of the REST API's error classes.
 */
const CODE_BY_STATUS = {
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

export function codeForStatus(status) {
  return CODE_BY_STATUS[status] || `http_${status}`;
}

/**
 * Files never write a line: the build's own (`/_nuxt/`), `public/`, the
 * messages, and what the BFF serves as a file (theme, images, icons).
 */
const ASSET = /^\/(?:_nuxt|_i18n|_ipx|fonts|wasm|api\/_nuxt_icon|api\/img|api\/theme)(?:\/|$)|\.[a-z0-9]+$/i;

function isAsset(path) {
  return ASSET.test(path.split("?")[0]);
}

/**
 * Nuxt renders the error page of a failed page through this route, inside
 * the page's request. The page's line tells the problem once.
 */
const ERROR_PAGE = /^\/__nuxt_error(?:\?|$)/;

/**
 * The route's template, never the path with its values: a page's from the
 * app plugin `app/plugins/page-route.server.ts`, a BFF route's from Nitro's
 * router.
 */
function routeOf(event) {
  const matched = event.context.matchedRoute?.path;
  return event.context.pageRoute ?? (matched && matched !== "/**" ? matched : "/*");
}

/**
 * The tenant of a BFF route with one in its path (`[tenantID]`, `[tenant]`),
 * as `tenant_id`; nothing for a route without one.
 */
function tenantFields(event) {
  const params = event.context.params ?? {};
  const tenant = params.tenantID ?? params.tenant;
  return tenant ? { tenant_id: tenant } : {};
}

/**
 * Whether `error` is an exception without a status of its own: thrown as is
 * and only wrapped by h3 or Nuxt, not raised with a status (`createError`)
 * and not a failed call that brings one.
 */
function withoutStatus(error) {
  const thrown = isError(error) && error.cause instanceof Error ? error.cause : error;
  if (isError(thrown)) return false;
  return typeof (thrown.statusCode ?? thrown.status) !== "number";
}

/**
 * Level and error fields of the line. Only an exception without a status is
 * the storefront's own error: 500 on error with its stack. A status passed
 * on, such as the API's, stays on info with its code.
 */
function outcome(status, request, error) {
  if (error && withoutStatus(error)) {
    return { level: "error", fields: { err_code: "internal_error", err: error } };
  }
  if (status < 400) return { level: "info", fields: {} };
  const errCode = request.errCode ?? codeForStatus(status);
  return { level: status >= 500 && !request.errCode ? "error" : "info", fields: { err_code: errCode } };
}

/**
 * The status of the answer. Behind an error it is 500 for an exception
 * without a status, else what the error handler answered, or the error's
 * own where no handler set one.
 */
function statusOf(event, error) {
  if (!error) return event.node.res.statusCode;
  if (withoutStatus(error)) return 500;
  const answered = event.node.res.statusCode;
  return answered >= 400 ? answered : error.statusCode || 500;
}

function writeLine(event, request, startedAt, error) {
  const durationMs = Math.round(performance.now() - startedAt);
  const status = statusOf(event, error);
  if (status < 400 && durationMs <= SLOW_REQUEST_MS) return;
  if (request.forAsset || ERROR_PAGE.test(event.path)) return;

  const { level, fields } = outcome(status, request, error);
  logger[level](
    {
      log_event: "http.request",
      http_method: event.method,
      http_route: routeOf(event),
      ...tenantFields(event),
      http_status: status,
      duration_ms: durationMs,
      ...fields,
    },
    status >= 400 ? "Request failed" : "Slow request",
  );
}

/**
 * A call the server made to itself while it served `outer` hands the code of
 * its error on: a page that passes the status of a failed call on names the
 * same code, the API's or `backend_unreachable`.
 */
function handUp(request, outer) {
  if (outer && request.errCode) outer.errCode = request.errCode;
}

/**
 * Serves every request of an h3 app with its own `request_id` and writes its
 * line `http.request` (ECCdigital/tickets#1454).
 *
 * A request from outside gets a new UUID; an `x-request-id` it brings is
 * dropped, never trusted. A request the server makes to itself while it
 * serves another, such as a BFF route a page calls while it renders, is
 * served inside that one and takes its id. The id goes back in the answer's
 * `x-request-id`.
 *
 * The line follows once the answer is out, only from status 400 on or above
 * 2 s, never for a file. A failed request is answered by the app's error
 * handler after `app.handler` has thrown, so that handler runs inside the
 * request too and the line waits for it.
 */
export function logRequests(app) {
  const KEY = "requestLog";
  const handle = app.handler;
  app.handler = (event) => {
    const outer = currentRequest();
    const request = {
      requestId: outer?.requestId ?? randomUUID(),
      // The `err_code` of an error behind the answer, see `currentRequest`.
      errCode: null,
      // A file, or a call made while serving one, never writes its line.
      forAsset: outer?.forAsset || isAsset(event.path),
    };
    const startedAt = performance.now();
    event.context[KEY] = { request, startedAt };
    delete event.node.req.headers["x-request-id"];
    event.headers.delete("x-request-id");
    setResponseHeader(event, "x-request-id", request.requestId);
    return runInRequest(request, async () => {
      await handle(event);
      writeLine(event, request, startedAt);
    }).finally(() => handUp(request, outer));
  };

  const onError = app.options.onError;
  app.options.onError = (error, event) => {
    const served = event.context[KEY];
    if (!served) return onError?.(error, event);
    return runInRequest(served.request, async () => {
      try {
        await onError?.(error, event);
      } finally {
        writeLine(event, served.request, served.startedAt, error);
      }
    });
  };
}
