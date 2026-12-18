import type { RuntimeNuxtHooks } from "#app";
import { createHooks } from "hookable";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reportBrowserErrors } from "~/utils/browserErrorReporter";

/**
 * ECCdigital/tickets#1457: what the storefront's browser sends to
 * `POST /api/browser-errors`. Reported are Nuxt's error hooks and the
 * window's `error` and `unhandledrejection`, each error once and at most 5
 * per page load, never a failed call of the BFF and never an error without a
 * frame of the own bundle.
 */

const ORIGIN = "https://buchen.example.de";
const ROUTE = "/t/:tenantID/bookables/:id()";

type Hooks = ReturnType<typeof createHooks<RuntimeNuxtHooks>>;

let hooks: Hooks;
let target: EventTarget;
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  hooks = createHooks();
  target = new EventTarget();
  fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function start() {
  reportBrowserErrors({
    nuxtApp: hooks,
    router: { currentRoute: { value: { matched: [{ path: "/t/:tenantID" }, { path: ROUTE }] } } },
    target,
    origin: ORIGIN,
    endpoint: "/api/browser-errors",
    version: "1.5.0",
  });
}

/** A stack with a frame of the storefront's own bundle. */
function ownStack(message: string, frame = "a.loadBookings", line = 1) {
  return [`TypeError: ${message}`, `    at ${frame} (${ORIGIN}/_nuxt/BhX3k9Qa.js:${line}:121)`].join("\n");
}

function ownError(message: string, frame?: string, line?: number) {
  const error = new TypeError(message);
  error.stack = ownStack(message, frame, line);
  return error;
}

function sentReports() {
  return fetchMock.mock.calls.map(([url, init]) => ({ url, init, body: JSON.parse(init.body) }));
}

function fireWindowError(error: unknown) {
  target.dispatchEvent(Object.assign(new Event("error"), { error, message: (error as Error)?.message }));
}

function fireUnhandledRejection(reason: unknown) {
  target.dispatchEvent(Object.assign(new Event("unhandledrejection"), { reason }));
}

describe("reportBrowserErrors — what the storefront's browser sends", () => {
  it("reports an error of a component to /api/browser-errors without a cookie", async () => {
    start();

    await hooks.callHook("vue:error", ownError("Cannot read properties of undefined (reading 'items')"), null, "mounted hook");

    expect(sentReports()).toEqual([
      {
        url: "/api/browser-errors",
        init: expect.objectContaining({
          method: "POST",
          keepalive: true,
          credentials: "omit",
          headers: { "content-type": "application/json" },
        }),
        body: {
          err_name: "TypeError",
          err_message: "Cannot read properties of undefined (reading 'items')",
          err_stack: ownStack("Cannot read properties of undefined (reading 'items')"),
          page_route: ROUTE,
          client_version: "1.5.0",
        },
      },
    ]);
  });

  it("reports an error of the app's start, window error and unhandledrejection", async () => {
    start();

    await hooks.callHook("app:error", ownError("plugin failed"));
    fireWindowError(ownError("from a handler"));
    fireUnhandledRejection(ownError("from a promise"));

    expect(sentReports().map((report) => report.body.err_message)).toEqual([
      "plugin failed",
      "from a handler",
      "from a promise",
    ]);
  });

  it("reports each error once", async () => {
    start();

    const error = ownError("boom");
    await hooks.callHook("vue:error", error, null, "render");
    fireWindowError(error);
    fireUnhandledRejection(ownError("boom"));

    expect(sentReports()).toHaveLength(1);
  });

  it("reports at most 5 errors per page load", async () => {
    start();

    for (let i = 0; i < 7; i += 1) fireWindowError(ownError(`boom ${i}`, "a.f", i + 1));

    expect(sentReports().map((report) => report.body.err_message)).toEqual([
      "boom 0",
      "boom 1",
      "boom 2",
      "boom 3",
      "boom 4",
    ]);
  });

  it("does not report an error without a frame of the own bundle", () => {
    start();

    const extension = new TypeError("from an extension");
    extension.stack = "TypeError: from an extension\n    at chrome-extension://abcdef/content.js:3:14";
    const foreign = new Error("from a foreign script");
    foreign.stack = "Error: from a foreign script\n    at https://cdn.example.com/_nuxt/widget.js:1:20";
    fireWindowError(extension);
    fireWindowError(foreign);
    // A foreign script's error, as the browser hides it: no error object.
    fireWindowError(null);
    fireUnhandledRejection("a string, no error");

    expect(sentReports()).toEqual([]);
  });

  it("does not report a failed call of the BFF", async () => {
    start();

    const fetchError = Object.assign(ownError("[GET] \"/api/bookings\": 500 Internal Server Error"), {
      name: "FetchError",
      statusCode: 500,
    });
    // Nuxt wraps the failed call of `useFetch` into a NuxtError.
    const wrapped = Object.assign(ownError("Request failed"), { statusCode: 500, cause: fetchError });
    await hooks.callHook("vue:error", fetchError, null, "setup function");
    fireUnhandledRejection(fetchError);
    await hooks.callHook("app:error", wrapped);

    expect(sentReports()).toEqual([]);
  });

  it("reports an error the app raises with a status (createError, showError)", async () => {
    start();

    const nuxtError = Object.assign(ownError("Catalog missing"), { statusCode: 500, __nuxt_error: true });
    await hooks.callHook("app:error", nuxtError);

    expect(sentReports()).toEqual([
      expect.objectContaining({ body: expect.objectContaining({ err_message: "Catalog missing" }) }),
    ]);
  });

  it("reports a chunk that failed to load, which has no frame of its own", async () => {
    start();

    const error = new TypeError(`Failed to fetch dynamically imported module: ${ORIGIN}/_nuxt/Cq1x2y3z.js`);
    error.stack = error.message;
    await hooks.callHook("app:chunkError", { error });

    expect(sentReports().map((report) => report.body.err_message)).toEqual([error.message]);
  });

  it("cuts a long stack until the report fits the BFF's 8 KB", async () => {
    start();

    const error = ownError("deep");
    error.stack = `${error.stack}\n${"    at x (https://elsewhere.example/a.js:1:1)\n".repeat(400)}`;
    fireWindowError(error);

    const [{ init, body }] = sentReports();
    expect(new Blob([init.body]).size).toBeLessThanOrEqual(8 * 1024);
    expect(body.err_stack.startsWith(ownStack("deep"))).toBe(true);
  });
});
