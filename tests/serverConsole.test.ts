import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { format } from "node:util";
import { createBackend, createBrowser, createStorefront } from "./fixtures/tokenWorld";

/**
 * The BFF writes through pino or not at all (ECCdigital/tickets#1456): the
 * start of the SSO sign-in never writes Keycloak's configuration, and the
 * user's bookings write no line of their own when they load, neither the
 * bookings nor how long the API took. A slow request has its request line.
 */

const { default: ssoLogin } = await import("~~/server/api/auth/sso/login.get");
const { default: bookings } = await import("~~/server/api/bookings/index.get.js");

const output: string[] = [];

beforeEach(() => {
  output.length = 0;
  for (const level of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, level).mockImplementation((...args) => {
      output.push(format(...args));
    });
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the BFF's own output", () => {
  it("the SSO sign-in's start writes nothing, Keycloak's configuration least of all", async () => {
    const storefront = createStorefront(createBackend(), { "/api/auth/sso/login": ssoLogin });

    const answer = await createBrowser({}).call(storefront, "/api/auth/sso/login?redirect=/account");

    expect(answer.status).toBe(302);
    expect(answer.headers.get("location")).toMatch(/^http:\/\/keycloak\/realms\/city\//);
    expect(output).toEqual([]);
    expect(storefront.lines()).toEqual([]);
  });

  it("the user's bookings write nothing when they load", async () => {
    const backend = createBackend();
    backend.answerWith("/api/bookings/assigned", 200, [
      { id: "booking-1", tenantId: "t1", name: "Erika Mustermann", mail: "erika@example.org" },
    ]);
    backend.answerWith("/api/t1/group-bookings", 200, []);
    const storefront = createStorefront(backend, { "/api/bookings": bookings });

    const answer = await createBrowser(backend.validSession()).call(storefront, "/api/bookings");

    expect(answer.status).toBe(200);
    expect(answer.body).toEqual([expect.objectContaining({ id: "booking-1" })]);
    expect(output).toEqual([]);
    expect(storefront.lines()).toEqual([]);
  });
});
