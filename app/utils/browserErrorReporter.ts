import { isChunkLoadFailure } from "~~/shared/utils/chunkLoadFailure";

/**
 * Errors in the browser go to `POST /api/browser-errors`, which writes them
 * as `browser.error` (log standard, ECCdigital/tickets#1457). The plugin
 * `app/plugins/browser-errors.client.ts` starts it.
 *
 * Reported are Nuxt's error hooks (`vue:error`, `app:error`,
 * `app:chunkError`) and the window's `error` and `unhandledrejection`, each
 * error once and at most 5 per page load. Not reported are failed calls of
 * the BFF and errors without a frame of the own bundle (extensions, foreign
 * scripts, `Script error.`); a chunk that failed to load has none and is
 * reported all the same. The report carries no cookie, and the reporter
 * keeps nothing in storage.
 */

const MAX_REPORTS_PER_PAGE = 5;

/** The BFF takes at most 8 KB; the log keeps 500 characters of the message. */
const MAX_BODY_BYTES = 8 * 1024 - 256;
const MAX_MESSAGE_CHARS = 500;

type Hookable = {
  hook: (name: never, fn: (...args: never[]) => unknown) => unknown;
};

type RouterLike = {
  currentRoute: { value: { matched: { path: string }[] } };
};

export type BrowserErrorReporterOptions = {
  /** Nuxt's app: its hooks `vue:error`, `app:error` and `app:chunkError`. */
  nuxtApp: Hookable;
  router: RouterLike;
  /** Where `error` and `unhandledrejection` are heard, the window. */
  target: EventTarget;
  /** The page's origin, its own bundle's frames start with it. */
  origin: string;
  endpoint: string;
  version: string;
};

type Report = {
  err_name?: string;
  err_message: string;
  err_stack: string;
  page_route?: string;
  client_version?: string;
};

function byteSize(text: string) {
  return new Blob([text]).size;
}

/** The report as JSON, its stack cut until it fits the BFF's limit. */
function encode(report: Report) {
  let stack = report.err_stack.slice(0, MAX_BODY_BYTES);
  let json = JSON.stringify({ ...report, err_stack: stack });
  while (byteSize(json) > MAX_BODY_BYTES && stack.length > 0) {
    stack = stack.slice(0, Math.floor(stack.length * 0.8));
    json = JSON.stringify({ ...report, err_stack: stack });
  }
  return json;
}

/** A frame of the own bundle: `<this origin>/…/_nuxt/<file>.js:<line>:<column>`. */
function ownFramePattern(origin: string) {
  const escaped = origin.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`${escaped}/(?:[^\\s()]*/)?_nuxt/[\\w.-]+\\.js:\\d+:\\d+`);
}

/**
 * A failed call of the BFF: `$fetch`'s `FetchError`, also as the cause of
 * the error Nuxt makes of it. The request line of the BFF tells about it, if
 * anything. An error the app raises with a status (`createError`,
 * `showError`) is no failed call and is reported.
 */
function isCallFailure(error: Error) {
  let current: unknown = error;
  // A few causes deep at most: a chain can loop.
  for (let depth = 0; current instanceof Error && depth < 5; depth += 1) {
    if (current.name === "FetchError") return true;
    current = current.cause;
  }
  return false;
}

function pageRoute(router: RouterLike) {
  return router.currentRoute.value.matched.at(-1)?.path;
}

export function reportBrowserErrors({
  nuxtApp,
  router,
  target,
  origin,
  endpoint,
  version,
}: BrowserErrorReporterOptions) {
  const ownFrame = ownFramePattern(origin);
  const seen = new Set<string>();
  let sent = 0;

  function report(error: unknown) {
    if (!(error instanceof Error) || isCallFailure(error)) return;
    const stack = typeof error.stack === "string" ? error.stack : "";
    const frame = stack.match(ownFrame)?.[0];
    if (!frame && !isChunkLoadFailure(error.name, error.message)) return;

    const message = String(error.message || error.name || "Error");
    const key = `${error.name}|${message}|${frame ?? ""}`;
    if (seen.has(key) || sent >= MAX_REPORTS_PER_PAGE) return;
    seen.add(key);
    sent += 1;

    const body = encode({
      err_name: error.name ? String(error.name).slice(0, 100) : undefined,
      err_message: message.slice(0, MAX_MESSAGE_CHARS),
      err_stack: stack,
      page_route: pageRoute(router),
      client_version: version || undefined,
    });
    try {
      fetch(endpoint, {
        method: "POST",
        keepalive: true,
        credentials: "omit",
        headers: { "content-type": "application/json" },
        body,
      }).catch(() => {});
    } catch {
      // Reporting never adds an error of its own.
    }
  }

  const on = nuxtApp.hook as (name: string, fn: (...args: unknown[]) => void) => unknown;
  on("vue:error", (error) => report(error));
  on("app:error", (error) => report(error));
  on("app:chunkError", (payload) => report((payload as { error?: unknown } | undefined)?.error));
  target.addEventListener("error", (event) => report((event as ErrorEvent).error));
  target.addEventListener("unhandledrejection", (event) =>
    report((event as PromiseRejectionEvent).reason),
  );
}
