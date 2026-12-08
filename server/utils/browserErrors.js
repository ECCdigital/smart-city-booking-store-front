import { resolve } from "node:path";
import { getRequestHeader, getRequestURL, getRequestWebStream, setResponseStatus } from "h3";
import { logger } from "~~/server/api/utils/logger.js";
import { isChunkLoadFailure } from "~~/shared/utils/chunkLoadFailure";
import { createStackTranslator } from "~~/server/utils/stackTrace.js";

/**
 * `POST /api/browser-errors`: errors from the storefront's browser, as one
 * `browser.error` line each (log standard, ECCdigital/tickets#1419).
 *
 * The answer is always 204, whatever happens: a report from a foreign
 * origin, over 8 KB, off the schema or over the budget of its address writes
 * no line, and the browser learns nothing from it. The line carries no
 * person, no IP and no user agent.
 *
 * The wire format matches the Admin UI's `<BFF base>/browser-errors`: a JSON
 * object with `err_message` (required), `err_name`, `err_stack`,
 * `page_route` and `client_version`. Every other field is dropped.
 */

const MAX_BODY_BYTES = 8 * 1024;

/** Reports per address and minute, a budget of its own. */
const REPORTS_PER_MINUTE = 10;
const MINUTE_MS = 60 * 1000;

const STRING_FIELDS = {
  err_name: { max: 100 },
  err_message: { max: 2000, required: true },
  err_stack: { max: 8192 },
  page_route: { max: 200, pattern: /^\/[^\s?#]*$/ },
  client_version: { max: 50, pattern: /^[\w.+-]+$/ },
};

/** The known fields of `body`, or `null` when it is off the schema. */
function readReport(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const report = {};
  for (const [field, rule] of Object.entries(STRING_FIELDS)) {
    const value = body[field];
    if (value === undefined || value === null) {
      if (rule.required) return null;
      continue;
    }
    if (typeof value !== "string" || value.length > rule.max) return null;
    if (rule.required && !value.trim()) return null;
    if (rule.pattern && !rule.pattern.test(value)) return null;
    report[field] = value;
  }
  return report;
}

/**
 * The body as text, or `null` when it is over `max` bytes. It is read only
 * up to the limit, whatever `content-length` claims.
 */
async function readCappedBody(event, max) {
  if (Number(getRequestHeader(event, "content-length")) > max) return null;
  const stream = getRequestWebStream(event);
  if (!stream) return null;
  const reader = stream.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunk = typeof value === "string" ? Buffer.from(value) : value;
    size += chunk.byteLength;
    if (size > max) {
      reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * Only a browser on the storefront's own origin may report: the origin of
 * `userBaseUrl` where it is set (behind a TLS-terminating proxy the request
 * looks like http), else the origin the request came to.
 */
function fromOwnOrigin(event, userBaseUrl) {
  const origin = getRequestHeader(event, "origin");
  if (!origin) return false;
  try {
    const own = userBaseUrl
      ? new URL(userBaseUrl).origin
      : getRequestURL(event, { xForwardedHost: true, xForwardedProto: true }).origin;
    return new URL(origin).origin === own;
  } catch {
    return false;
  }
}

const PRIVATE_ADDRESS =
  /^(?:127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|::1$|f[cd][0-9a-f]{2}:|fe80:)/i;

function bareAddress(address) {
  return String(address || "")
    .trim()
    .replace(/^::ffff:/i, "");
}

/**
 * The address a report counts against. The storefront sits behind the edge
 * proxy, so the socket is a proxy: walking `X-Forwarded-For` from the right,
 * the first public address is the one the edge saw. Entries further left
 * come from the browser and are never trusted over it. Used for the budget
 * only, never logged.
 */
function clientAddress(event) {
  const hops = [
    bareAddress(event.node.req.socket?.remoteAddress),
    ...String(getRequestHeader(event, "x-forwarded-for") || "")
      .split(",")
      .map(bareAddress)
      .filter(Boolean)
      .reverse(),
  ];
  return hops.find((hop) => hop && !PRIVATE_ADDRESS.test(hop)) || hops[0];
}

/** A fixed window per address; spent windows are swept on the way. */
function createBudget(limit, windowMs) {
  const windows = new Map();
  return function spend(key, now = Date.now()) {
    if (windows.size > 10000) {
      for (const [k, w] of windows) {
        if (now - w.start >= windowMs) windows.delete(k);
      }
    }
    const current = windows.get(key);
    if (!current || now - current.start >= windowMs) {
      windows.set(key, { start: now, count: 1 });
      return true;
    }
    current.count += 1;
    return current.count <= limit;
  };
}

/** Family and major version from the user agent, e.g. `Chrome 131`. */
function browserOf(userAgent) {
  const ua = String(userAgent || "");
  const families = [
    ["Edge", /\bEdg(?:e|A|iOS)?\/(\d+)/],
    ["Opera", /\bOPR\/(\d+)/],
    ["Samsung Internet", /\bSamsungBrowser\/(\d+)/],
    ["Firefox", /\b(?:Firefox|FxiOS)\/(\d+)/],
    ["Chrome", /\b(?:Chrome|CriOS)\/(\d+)/],
    ["Safari", /\bVersion\/(\d+)[\d.]*(?: Mobile\/\S+)? Safari\//],
  ];
  for (const [family, pattern] of families) {
    const match = pattern.exec(ua);
    if (match) return `${family} ${match[1]}`;
  }
  return "other";
}

function writeLine(report, event, translate) {
  // A chunk that failed to load after a deploy: warn, not error.
  const chunk = isChunkLoadFailure(report.err_name, report.err_message);
  const stack = report.err_stack ? translate(report.err_stack) : null;
  logger[chunk ? "warn" : "error"](
    {
      log_event: "browser.error",
      err_code: chunk ? "chunk_load_failed" : "browser_error",
      // The logger's serializer: one line, at most 500 characters.
      err: { message: report.err_message },
      ...(stack ? { err_stack: stack.errStack } : {}),
      stack_resolved: Boolean(stack?.stackResolved),
      ...(report.page_route ? { page_route: report.page_route } : {}),
      ...(report.client_version ? { client_version: report.client_version } : {}),
      browser: browserOf(getRequestHeader(event, "user-agent")),
    },
    chunk ? "Chunk failed to load in the browser" : "Error in the browser",
  );
}

/**
 * The handler of `POST /api/browser-errors`. By default from the runtime
 * config: `sourceMapDir` holds the build's `hidden` source maps (else
 * `.output/sourcemaps` below the working directory, as the build leaves
 * them), `userBaseUrl` names the public origin.
 */
export function createBrowserErrorsHandler(options = {}) {
  const spend = createBudget(REPORTS_PER_MINUTE, MINUTE_MS);
  let translate;

  async function handle(event) {
    const config = useRuntimeConfig(event);
    const userBaseUrl = options.userBaseUrl ?? config.userBaseUrl;
    if (!fromOwnOrigin(event, userBaseUrl)) return;
    const body = await readCappedBody(event, MAX_BODY_BYTES);
    const report = body === null ? null : readReport(parseJson(body));
    if (!report) return;
    if (!spend(clientAddress(event))) return;
    translate ??= createStackTranslator(
      options.sourceMapDir || config.sourceMapDir || resolve(".output/sourcemaps"),
    );
    writeLine(report, event, translate);
  }

  return async (event) => {
    try {
      await handle(event);
    } catch {
      // Reporting never answers with an error of its own.
    }
    setResponseStatus(event, 204);
    return null;
  };
}
