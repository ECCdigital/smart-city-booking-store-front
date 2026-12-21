import * as h3 from "h3";
import { beforeEach, describe, expect, it, vi } from "vitest";

// The checkout's completion and the backend's limits per IP
// (ECCdigital/tickets#1763): the backend counts them against the visitor, so
// the single and the group completion name the visitor's address. The routes
// run on real h3 with the real `serverFetch`; `$fetch` stands in for the
// backend and records what the storefront sends.

vi.mock("~~/server/api/utils/logger.js", () => ({
  logger: { warn: () => {}, info: () => {}, error: () => {} },
  currentRequest: () => undefined,
}));

type BackendCall = { url: string; headers: Record<string, string> };
const backendCalls: BackendCall[] = [];

vi.stubGlobal("useRuntimeConfig", () => ({ apiBaseUrl: "http://backend" }));
vi.stubGlobal(
  "$fetch",
  vi.fn(async (url: string, options: { headers?: Record<string, string> }) => {
    backendCalls.push({ url, headers: { ...options.headers } });
    return { success: true };
  }),
);
for (const name of [
  "defineEventHandler",
  "readBody",
  "getRequestHeader",
  "getCookie",
  "createError",
] as const) {
  vi.stubGlobal(name, h3[name]);
}

const { default: complete } = await import(
  "~~/server/api/checkout/complete.post.js"
);
const { default: groupComplete } = await import(
  "~~/server/api/checkout/group-complete.post.js"
);

const app = h3
  .createApp()
  .use("/api/checkout/complete", complete)
  .use("/api/checkout/group-complete", groupComplete);
const handle = h3.toWebHandler(app);

const BODY = {
  tenantID: "tenant-1",
  bookableItems: [{ bookableId: "room-1", amount: 1 }],
  bookingAttempts: [{ timeBegin: 1, timeEnd: 2 }],
};

describe("the checkout's completion", () => {
  beforeEach(() => {
    backendCalls.length = 0;
  });

  it.each([
    ["/api/checkout/complete", "http://backend/api/v2/tenant-1/checkout"],
    [
      "/api/checkout/group-complete",
      "http://backend/api/v2/tenant-1/checkout/group",
    ],
  ])(
    "%s names the visitor's address to the backend in X-Forwarded-For",
    async (path, backendPath) => {
      const response = await handle(
        new Request(`https://booking.example.com${path}`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-forwarded-for": "203.0.113.7",
          },
          body: JSON.stringify(BODY),
        }),
      );

      expect(response.status).toBe(200);
      expect(backendCalls).toHaveLength(1);
      expect(backendCalls[0]!.url).toBe(`${backendPath}?simulate=false`);
      expect(backendCalls[0]!.headers["X-Forwarded-For"]).toBe("203.0.113.7");
    },
  );
});
