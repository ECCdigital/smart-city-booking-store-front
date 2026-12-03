import * as h3 from "h3";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

// `kc_idp_hint` of the instance (ECCdigital/tickets#1480): only the silent
// check sends it to Keycloak, the login by click never does. The routes run
// on real h3; Nitro's auto-imports are stubbed with it, and $fetch answers
// for the backend's public instance.
const ORIGIN = "https://booking.example.com";
const AUTHORIZATION =
  "https://sso.example.com/realms/guben-sso/protocol/openid-connect/auth";

let kcIdpHint: string | undefined;

vi.stubGlobal("useRuntimeConfig", () => ({
  apiBaseUrl: "http://backend",
  userBaseUrl: ORIGIN,
  public: { adminBaseUrl: "" },
}));
vi.stubGlobal(
  "$fetch",
  vi.fn(async (url: string) => {
    if (url === "http://backend/api/instances/public") {
      return {
        applications: [
          {
            id: "keycloak",
            active: true,
            serverUrl: "https://sso.example.com",
            realm: "guben-sso",
            publicClient: "booking-client",
            ...(kcIdpHint === undefined ? {} : { kcIdpHint }),
          },
        ],
      };
    }
    throw new Error(`unexpected call to ${url}`);
  }),
);
for (const name of [
  "defineEventHandler",
  "getQuery",
  "setCookie",
  "sendRedirect",
  "getRequestURL",
  "createError",
] as const) {
  vi.stubGlobal(name, h3[name]);
}
const { safeReturnTarget } = await import("~~/server/utils/returnTarget");
vi.stubGlobal("safeReturnTarget", safeReturnTarget);

// What the storefront logs is not this test's concern.
const { useDestination } = await import("~~/server/api/utils/logger.js");
useDestination({ write: () => {} });

const { default: silentCheck } = await import(
  "~~/server/api/auth/sso/silent-check.get"
);
const { default: login } = await import("~~/server/api/auth/sso/login.get");

const app = h3
  .createApp()
  .use("/api/auth/sso/silent-check", silentCheck)
  .use("/api/auth/sso/login", login);
const handle = h3.toWebHandler(app);

async function keycloakAddressOf(route: "silent-check" | "login") {
  const response = await handle(
    new Request(`${ORIGIN}/api/auth/sso/${route}?redirect=%2F`),
  );
  expect(response.status).toBe(302);
  const location = new URL(response.headers.get("location") ?? "");
  expect(`${location.origin}${location.pathname}`).toBe(AUTHORIZATION);
  return location.searchParams;
}

// The instance is read with a cache of 60 s; each test starts after it.
vi.useFakeTimers({ toFake: ["Date"] });
afterAll(() => {
  vi.useRealTimers();
});
beforeEach(() => {
  vi.setSystemTime(Date.now() + 61_000);
  kcIdpHint = undefined;
});

describe("the silent check", () => {
  it("sends the instance's kc_idp_hint with prompt=none", async () => {
    kcIdpHint = "Guben";

    const params = await keycloakAddressOf("silent-check");

    expect(params.get("prompt")).toBe("none");
    expect(params.get("kc_idp_hint")).toBe("Guben");
  });

  for (const none of [undefined, ""]) {
    it(`sends no kc_idp_hint when the instance has ${JSON.stringify(none)}`, async () => {
      kcIdpHint = none;

      const params = await keycloakAddressOf("silent-check");

      expect(params.get("prompt")).toBe("none");
      expect(params.has("kc_idp_hint")).toBe(false);
    });
  }

  it("sends a hint changed at the instance once the cache of 60 s has passed, without a deploy", async () => {
    await keycloakAddressOf("silent-check");

    kcIdpHint = "Guben";
    vi.setSystemTime(Date.now() + 61_000);

    expect((await keycloakAddressOf("silent-check")).get("kc_idp_hint")).toBe(
      "Guben",
    );
  });
});

describe("the login by click", () => {
  it("never sends kc_idp_hint, even when the instance has one", async () => {
    kcIdpHint = "Guben";

    const params = await keycloakAddressOf("login");

    expect(params.has("kc_idp_hint")).toBe(false);
    expect(params.has("prompt")).toBe(false);
  });
});
