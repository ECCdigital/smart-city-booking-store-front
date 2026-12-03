import { createError, type H3Event } from "h3";
import { format } from "node:util";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createBackend, createBrowser, createStorefront } from "./fixtures/tokenWorld";

/**
 * ECCdigital/tickets#1455: every call of the storefront to the API goes
 * through one wrapper. It hands the request's id on as `x-request-id`, gives
 * up after 30 s, and writes its own line `api.call` only when the API cannot
 * be reached or does not answer in time.
 */

const { default: permissionsRoute } = await import(
  "~~/server/api/checkout/[bookableID]/permissions.get.js"
);

const PERMISSIONS = "/api/checkout/bookable-1/permissions?tenantID=tenant-1";
const BACKEND_PERMISSIONS = "/api/v2/tenant-1/checkout/permissions/bookable-1";
const routes = { "/api/checkout/:bookableID/permissions": permissionsRoute };

afterEach(() => {
  vi.useRealTimers();
});

describe("a call of a BFF route to the API", () => {
  it("carries the request's id as x-request-id", async () => {
    const backend = createBackend();
    const storefront = createStorefront(backend, routes);

    const answer = await createBrowser({}).call(storefront, PERMISSIONS);

    expect(answer.status).toBe(200);
    expect(backend.state.requests).toEqual([
      { path: BACKEND_PERMISSIONS, requestId: answer.headers.get("x-request-id") },
    ]);
  });

  it("gives up after 30 s: 504 and one line api.call backend_timeout on error", async () => {
    vi.useFakeTimers();
    const backend = createBackend();
    backend.state.hangs = true;
    const storefront = createStorefront(backend, routes);

    const pending = createBrowser({}).call(storefront, PERMISSIONS);
    await vi.advanceTimersByTimeAsync(29_999);
    expect(storefront.lines()).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    const answer = await pending;

    expect(answer.status).toBe(504);
    const requestId = answer.headers.get("x-request-id");
    expect(storefront.lines()).toEqual([
      expect.objectContaining({
        level: 50,
        log_event: "api.call",
        result: "failed",
        err_code: "backend_timeout",
        request_id: requestId,
      }),
      expect.objectContaining({
        level: 30,
        log_event: "http.request",
        http_status: 504,
        err_code: "backend_timeout",
        request_id: requestId,
      }),
    ]);
  });

  it("answers 502 and writes one line api.call backend_unreachable on error when the API is down", async () => {
    const backend = createBackend();
    backend.state.down = true;
    const storefront = createStorefront(backend, routes);

    const answer = await createBrowser({}).call(storefront, PERMISSIONS);

    expect(answer.status).toBe(502);
    expect(storefront.lines()).toEqual([
      expect.objectContaining({ level: 50, log_event: "api.call", result: "failed", err_code: "backend_unreachable" }),
      expect.objectContaining({ level: 30, log_event: "http.request", http_status: 502, err_code: "backend_unreachable" }),
    ]);
  });

  it("passes an error of the API on in the request line, on info with the API's code", async () => {
    const backend = createBackend();
    backend.answerWith(BACKEND_PERMISSIONS, 409, { success: false, code: "booking_conflict", message: "Taken" });
    const storefront = createStorefront(backend, routes);

    const answer = await createBrowser({}).call(storefront, PERMISSIONS);

    expect(answer.status).toBe(409);
    expect(storefront.lines()).toEqual([
      expect.objectContaining({
        level: 30,
        log_event: "http.request",
        http_status: 409,
        err_code: "booking_conflict",
        request_id: answer.headers.get("x-request-id"),
      }),
    ]);
  });

  it("keeps an error 500 of the API on info: the API writes the error line", async () => {
    const backend = createBackend();
    backend.answerWith(BACKEND_PERMISSIONS, 500, { success: false, message: "Internal" });
    const storefront = createStorefront(backend, routes);

    const answer = await createBrowser({}).call(storefront, PERMISSIONS);

    expect(answer.status).toBe(500);
    expect(storefront.lines()).toEqual([
      expect.objectContaining({ level: 30, log_event: "http.request", http_status: 500, err_code: "internal_error" }),
    ]);
  });
});

/** What Nuxt and Nitro give the page while it renders, see `tokenWorld`. */
const g = globalThis as unknown as {
  useRequestEvent: () => H3Event;
  $fetch: (url: string) => Promise<unknown>;
};

describe("a page whose call to the API fails while it renders on the server", () => {
  it("writes its line on info with the status it passes on and the API's code", async () => {
    const backend = createBackend();
    backend.answerWith(BACKEND_PERMISSIONS, 404, { success: false, code: "bookable_not_found" });
    const storefront = createStorefront(backend, routes, async () => {
      g.useRequestEvent().context.pageRoute = "/checkout/:id()";
      await g.$fetch(PERMISSIONS).catch((error) => {
        throw createError({ statusCode: error.statusCode, statusMessage: "Not found" });
      });
    });

    const answer = await createBrowser({}).load(storefront, "/checkout/bookable-1");

    expect(answer.status).toBe(404);
    const requestId = answer.headers.get("x-request-id");
    expect(backend.state.requests).toEqual([{ path: BACKEND_PERMISSIONS, requestId }]);
    expect(storefront.lines()).toEqual([
      expect.objectContaining({ http_route: "/api/checkout/:bookableID/permissions", request_id: requestId }),
      expect.objectContaining({
        level: 30,
        log_event: "http.request",
        http_route: "/checkout/:id()",
        http_status: 404,
        err_code: "bookable_not_found",
        request_id: requestId,
      }),
    ]);
  });

  it("writes no error line of its own when the API is down", async () => {
    const backend = createBackend();
    backend.state.down = true;
    const storefront = createStorefront(backend, routes, async () => {
      g.useRequestEvent().context.pageRoute = "/checkout/:id()";
      await g.$fetch(PERMISSIONS).catch((error) => {
        throw createError({ statusCode: error.statusCode, statusMessage: "Unavailable" });
      });
    });

    const answer = await createBrowser({}).load(storefront, "/checkout/bookable-1");

    expect(answer.status).toBe(502);
    // Every line on error is the wrapper's. (The page's GET to the BFF asks
    // once more on a 502, as ofetch does by default, so there are two.)
    const errorLines = storefront.lines().filter((line) => line.level >= 50);
    expect(errorLines.length).toBeGreaterThan(0);
    for (const line of errorLines) {
      expect(line).toMatchObject({ log_event: "api.call", err_code: "backend_unreachable" });
    }
    expect(storefront.lines().at(-1)).toMatchObject({
      log_event: "http.request",
      http_route: "/checkout/:id()",
      http_status: 502,
      err_code: "backend_unreachable",
    });
  });
});

/** The routes that called the API directly before (ECCdigital/tickets#1455). */
const DIRECT = {
  "POST /api/auth/login": ["login.post.js", { id: "ada", password: "pw" }],
  "POST /api/auth/signup": ["signup.post.js", { email: "ada", password: "pw", passwordRepeat: "pw" }],
  "GET /api/auth/me": ["me.get.ts"],
  "POST /api/auth/forgot-password": ["forgot-password.post.js", { email: "ada" }],
  "POST /api/auth/reset-password": ["reset-password.post.js", { token: "t", password: "pw" }],
  "POST /api/auth/resend-verification": ["resend-verification.post.js", { email: "ada" }],
  "POST /api/auth/verify-email": ["verify-email.post.js", { token: "t", id: "ada" }],
  "GET /api/auth/card-methods": ["card-methods.get.ts"],
  "POST /api/auth/card/signin": ["card/signin.post.ts", { appId: "a", publicId: "p", secret: "s" }],
  "POST /api/auth/card/signup": ["card/signup.post.ts", { appId: "a", publicId: "p", secret: "s", email: "ada" }],
  "POST /api/auth/card/verify-link": ["card/verify-link.post.ts", { token: "t", id: "ada" }],
  "POST /api/auth/sso/confirm": ["sso/confirm.post.ts", {}],
  "POST /api/auth/sso/register": ["sso/register.post.ts", {}],
  "GET /api/instance": ["../instance/index.get.js"],
  "GET /api/tenants": ["../tenants/index.get.js"],
} as const;

describe.each(Object.entries(DIRECT))("%s", (key, [file, body]) => {
  const [method, path] = key.split(" ");

  async function callWhileDown() {
    const { default: route } = await import(`../server/api/auth/${file}`);
    const backend = createBackend();
    backend.state.down = true;
    const storefront = createStorefront(backend, { [key]: route });
    const browser = createBrowser({ ...backend.validSession(), "kc-pending-token": "kc-access-1" });
    const answer = method === "POST" ? await browser.post(storefront, path, body) : await browser.call(storefront, path);
    return { answer, lines: storefront.lines() };
  }

  it("answers 502 when the API is down, with the wrapper's line api.call as the one error line", async () => {
    const { answer, lines } = await callWhileDown();

    expect(answer.status).toBe(502);
    expect(lines.filter((line) => line.level >= 50)).toEqual([
      expect.objectContaining({ log_event: "api.call", err_code: "backend_unreachable", request_id: answer.headers.get("x-request-id") }),
    ]);
    expect(lines.at(-1)).toMatchObject({ level: 30, log_event: "http.request", http_status: 502, err_code: "backend_unreachable" });
  });
});

/** Routes that wrote the API's error to the console themselves. */
const HANDLERS = {
  "/api/bookings/:tenantID/:bookingId/status": ["bookings/[tenantID]/[bookingId]/status.get.js", "/api/bookings/t1/b1/status"],
  "POST /api/bookings/:tenantID/:bookingId/cancel": ["bookings/[tenantID]/[bookingId]/cancel.post.js", "/api/bookings/t1/b1/cancel"],
  "/api/bookings/:tenantID/:bookingId/cancellation-refund-preview": [
    "bookings/[tenantID]/[bookingId]/cancellation-refund-preview.get.js",
    "/api/bookings/t1/b1/cancellation-refund-preview",
  ],
  "/api/tenants/:tenantID": ["tenants/[tenantID]/index.get.js", "/api/tenants/t1"],
  "/api/tenants/:tenantID/payment-providers": ["tenants/[tenantID]/payment-providers.get.js", "/api/tenants/t1/payment-providers"],
  "/api/tenants/:tenantID/user-roles": ["tenants/[tenantID]/user-roles.get.js", "/api/tenants/t1/user-roles"],
  "POST /api/checkout/complete": ["checkout/complete.post.js", "/api/checkout/complete"],
} as const;

describe.each(Object.entries(HANDLERS))("%s", (key, [file, path]) => {
  it("never logs an error of the API itself: the request line tells it", async () => {
    const { default: route } = await import(`../server/api/${file}`);
    const backend = createBackend();
    const storefront = createStorefront(backend, { [key]: route });
    const browser = createBrowser(backend.validSession());
    // Every path of the API answers with a conflict.
    const handle = backend.handle;
    backend.handle = async () => Response.json({ code: "some_conflict", contact: "ada@example.org" }, { status: 409 });
    const output: string[] = [];
    for (const level of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, level).mockImplementation((...args) => {
        output.push(format(...args));
      });
    }

    const answer = key.startsWith("POST ")
      ? await browser.post(storefront, path, { tenantID: "t1", bookableItems: [] })
      : await browser.call(storefront, path);
    backend.handle = handle;
    vi.restoreAllMocks();

    expect(answer.status).toBe(409);
    expect(output).toEqual([]);
    expect(storefront.lines()).toEqual([
      expect.objectContaining({ level: 30, log_event: "http.request", http_status: 409, err_code: "some_conflict" }),
    ]);
  });
});
