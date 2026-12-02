import { createError, type H3Event } from "h3";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createBackend, createBrowser, createStorefront } from "./fixtures/tokenWorld";

/**
 * ECCdigital/tickets#1454: every request of the storefront gets its own
 * `request_id`, and a request writes the line `http.request` only when it
 * fails or is slow.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("the request id", () => {
  it("is new for every request, an x-request-id from outside is ignored", async () => {
    const storefront = createStorefront(createBackend(), { "/api/ping": () => ({ ok: true }) });
    const browser = createBrowser({});

    const answer = await browser.call(storefront, "/api/ping", { "x-request-id": "fremd" });
    const again = await browser.call(storefront, "/api/ping", { "x-request-id": "fremd" });

    expect(answer.headers.get("x-request-id")).toMatch(UUID);
    expect(again.headers.get("x-request-id")).toMatch(UUID);
    expect(again.headers.get("x-request-id")).not.toBe(answer.headers.get("x-request-id"));
  });
});

/** What Nuxt and Nitro give the page while it renders, see `tokenWorld`. */
const g = globalThis as unknown as {
  useRequestEvent: () => H3Event;
  $fetch: (url: string) => Promise<unknown>;
};

afterEach(() => {
  vi.useRealTimers();
});

/** A page of the storefront: names its route like the app plugin, then renders `body`. */
function page(route: string, body: () => unknown | Promise<unknown>) {
  return async () => {
    g.useRequestEvent().context.pageRoute = route;
    return body();
  };
}

describe("the request line http.request", () => {
  it("is not written for a page that renders fine and fast", async () => {
    const storefront = createStorefront(createBackend(), {}, page("/", () => "Start"));

    const answer = await createBrowser({}).load(storefront, "/");

    expect(answer.status).toBe(200);
    expect(storefront.lines()).toEqual([]);
  });

  it("is written on info for a page that answers 404, with the route's template", async () => {
    const storefront = createStorefront(
      createBackend(),
      {},
      page("/bookables/:id()", () => {
        throw createError({ statusCode: 404, statusMessage: "Page not found" });
      }),
    );

    const answer = await createBrowser({}).load(storefront, "/bookables/raum-7");

    expect(answer.status).toBe(404);
    expect(storefront.lines()).toEqual([
      expect.objectContaining({
        level: 30,
        log_event: "http.request",
        request_id: answer.headers.get("x-request-id"),
        http_method: "GET",
        http_route: "/bookables/:id()",
        http_status: 404,
        duration_ms: expect.any(Number),
        err_code: "not_found",
      }),
    ]);
  });

  it("is written on info for a route that takes 2.5 s", async () => {
    vi.useFakeTimers();
    const storefront = createStorefront(createBackend(), {
      "/api/bookables/:tenantID": () => new Promise((resolve) => setTimeout(() => resolve([]), 2500)),
    });

    const pending = createBrowser({}).call(storefront, "/api/bookables/stadt");
    await vi.advanceTimersByTimeAsync(2500);
    const answer = await pending;

    expect(answer.status).toBe(200);
    expect(storefront.lines()).toEqual([
      expect.objectContaining({
        level: 30,
        log_event: "http.request",
        http_route: "/api/bookables/:tenantID",
        http_status: 200,
        duration_ms: 2500,
      }),
    ]);
    expect(storefront.lines()[0]).not.toHaveProperty("err_code");
  });

  it.each([
    ["/api/bookables/:tenantID", "/api/bookables/stadt"],
    ["/api/access/:tenant/points", "/api/access/stadt/points"],
  ])("names the tenant of a route with one as tenant_id (%s)", async (route, path) => {
    const storefront = createStorefront(createBackend(), {
      [route]: () => {
        throw createError({ statusCode: 404, statusMessage: "Tenant not found" });
      },
    });

    await createBrowser({}).call(storefront, path);

    expect(storefront.lines()).toEqual([
      expect.objectContaining({ log_event: "http.request", http_route: route, tenant_id: "stadt" }),
    ]);
  });

  it("names no tenant for a route without one", async () => {
    const storefront = createStorefront(createBackend(), {
      "/api/instance": () => {
        throw createError({ statusCode: 404, statusMessage: "Instance not found" });
      },
    });

    await createBrowser({}).call(storefront, "/api/instance");

    expect(storefront.lines()).toHaveLength(1);
    expect(storefront.lines()[0]).not.toHaveProperty("tenant_id");
  });

  it("is never written for an asset", async () => {
    const storefront = createStorefront(createBackend(), {});

    const answer = await createBrowser({}).call(storefront, "/_nuxt/gone.js");

    expect(answer.status).toBe(404);
    expect(storefront.lines()).toEqual([]);
  });

  it("is not written for the calls the server makes while it serves an asset", async () => {
    // Nitro hands a missing file of the build to Nuxt, which renders its 404 page.
    const storefront = createStorefront(
      createBackend(),
      {
        "/api/auth/me": () => {
          throw createError({ statusCode: 401, statusMessage: "Not authenticated" });
        },
      },
      async () => {
        await g.$fetch("/api/auth/me").catch(() => null);
        throw createError({ statusCode: 404, statusMessage: "Page not found" });
      },
    );

    const answer = await createBrowser({}).load(storefront, "/_nuxt/gone.js");

    expect(answer.status).toBe(404);
    expect(storefront.lines()).toEqual([]);
  });
});

describe("a page that calls a BFF route while it renders on the server", () => {
  it("shares its request_id with the call", async () => {
    const storefront = createStorefront(
      createBackend(),
      {
        "/api/events/:tenantID/event/:eventID": () => {
          throw createError({ statusCode: 404, statusMessage: "Event not found" });
        },
      },
      page("/events/:id()", () => g.$fetch("/api/events/stadt/event/fest-1")),
    );

    const answer = await createBrowser({}).load(storefront, "/events/fest-1");

    const requestId = answer.headers.get("x-request-id");
    expect(answer.status).toBe(404);
    expect(storefront.lines()).toEqual([
      expect.objectContaining({ http_route: "/api/events/:tenantID/event/:eventID", request_id: requestId }),
      expect.objectContaining({ http_route: "/events/:id()", http_status: 404, request_id: requestId }),
    ]);
  });
});

describe("a page that throws while it renders on the server", () => {
  it.each([
    ["as is", () => new TypeError("Cannot read properties of undefined (reading 'title')")],
    // Nuxt's error handler of the Vue app wraps it into a NuxtError (an H3Error).
    ["wrapped by Nuxt", () => createError(new TypeError("Cannot read properties of undefined (reading 'title')"))],
  ])("writes one line 500 on error with internal_error and the stack (%s)", async (_case, error) => {
    const storefront = createStorefront(
      createBackend(),
      {},
      page("/catalog/:catalogSlug()", () => {
        throw error();
      }),
    );

    const answer = await createBrowser({}).load(storefront, "/catalog/sport");

    expect(answer.status).toBe(500);
    const lines = storefront.lines();
    expect(lines).toEqual([
      expect.objectContaining({
        level: 50,
        log_event: "http.request",
        request_id: answer.headers.get("x-request-id"),
        http_route: "/catalog/:catalogSlug()",
        http_status: 500,
        err_code: "internal_error",
        err_message: "Cannot read properties of undefined (reading 'title')",
      }),
    ]);
    expect(lines[0].err_stack).toMatch(/^TypeError: Cannot read properties .* \| at /);
  });
});
