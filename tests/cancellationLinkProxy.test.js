import * as h3 from "h3";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { rateLimitWait } from "~~/shared/utils/retryAfter";

// „Neuen Link anfordern“ on the cancellation page (ECCdigital/tickets#1711).
// The backend counts its limit per IP against the visitor, so the route names
// the visitor's address and hands the 429 on. The route runs on real h3 with
// the real API wrapper; `$fetch` stands in for the backend.

vi.mock("~~/server/api/utils/logger.js", () => ({
  logger: { warn: () => {}, info: () => {}, error: () => {} },
  currentRequest: () => undefined,
}));

const ORIGIN = "https://shop.example";
const VISITOR = "203.0.113.7";

const backend = vi.fn();

vi.stubGlobal("useRuntimeConfig", () => ({ apiBaseUrl: "http://backend" }));
vi.stubGlobal("$fetch", backend);
for (const name of [
  "defineEventHandler",
  "getRouterParam",
  "getRequestHeader",
  "setResponseHeader",
  "setResponseStatus",
  "createError",
]) {
  vi.stubGlobal(name, h3[name]);
}

const { default: route } = await import(
  "../server/api/bookings/[tenantID]/[bookingId]/cancellation-link.post.js"
);
const app = h3.createApp();
app.use(
  h3
    .createRouter()
    .post("/api/bookings/:tenantID/:bookingId/cancellation-link", route),
);
const handle = h3.toWebHandler(app);

const ask = (path = "stadthalle/JQDK-AUYG", headers = {}) =>
  handle(
    new Request(`${ORIGIN}/api/bookings/${path}/cancellation-link`, {
      method: "POST",
      headers: { "x-forwarded-for": VISITOR, ...headers },
    }),
  );

/** A `$fetch` the backend refused, as ofetch rejects it. */
function refuse(status, data, headers = {}) {
  backend.mockRejectedValue(
    Object.assign(new Error(`[POST] ${status}`), {
      status,
      statusCode: status,
      data,
      response: { status, headers: new Headers(headers), _data: data },
    }),
  );
}

beforeEach(() => {
  backend.mockReset();
  backend.mockResolvedValue("Accepted");
});

describe("asking for a new cancellation link", () => {
  it("names the booking and the visitor's address to the backend", async () => {
    const response = await ask();

    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ success: true });
    expect(backend).toHaveBeenCalledTimes(1);
    const [url, options] = backend.mock.calls[0];
    expect(url).toBe(
      "http://backend/api/stadthalle/bookings/JQDK-AUYG/cancellation-link",
    );
    expect(options.method).toBe("POST");
    expect(options.headers).toEqual({ "X-Forwarded-For": VISITOR });
  });

  it("sends no session, so an expired one does not stand in the way", async () => {
    await ask(undefined, { cookie: "access-token=stale" });

    expect(backend.mock.calls[0][1].headers).toEqual({
      "X-Forwarded-For": VISITOR,
    });
  });

  it("encodes the path", async () => {
    await ask("a%20b/B%C3%BC");

    expect(backend.mock.calls[0][0]).toBe(
      "http://backend/api/a%20b/bookings/B%C3%BC/cancellation-link",
    );
  });

  it("hands the backend's 429 on with Retry-After, as the page reads it", async () => {
    refuse(
      429,
      { code: "too_many_requests", params: { retryAfterSeconds: 2400 } },
      { "Retry-After": "2400" },
    );

    const response = await ask();

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("2400");
    const body = await response.json();
    expect(rateLimitWait({ statusCode: 429, data: body })).toEqual({
      seconds: 2400,
    });
  });

  it("hands any other refusal on with its status", async () => {
    refuse(500, { code: "internal_error" });
    expect((await ask()).status).toBe(500);

    backend.mockRejectedValue(new TypeError("fetch failed"));
    expect((await ask()).status).toBe(502);
  });
});
