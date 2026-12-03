import { describe, expect, it } from "vitest";
import { createBackend, createBrowser, createStorefront } from "./fixtures/tokenWorld";

/**
 * ECCdigital/tickets#1476: the sign-in through Keycloak by hand signs a
 * person with an account in Biletado in without a second click. The page
 * `/sso/confirm` with „Benutzer wechseln“ is gone; without an account the
 * registration with consent stays.
 */

const { default: callback } = await import("~~/server/api/auth/sso/callback.get");
const CALLBACK = "/api/auth/sso/callback";

/** The cookies the sign-in by hand sets before it sends the browser to Keycloak. */
const SIGN_IN_STARTED = { "kc-state": "state-1", "kc-code-verifier": "verifier-1", "kc-redirect": "/checkout/7" };
/** The cookies the silent check sets before it asks Keycloak. */
const CHECK_STARTED = { ...SIGN_IN_STARTED, "kc-state": "silent_1" };

const PENDING = ["kc-pending-token", "kc-pending-refresh", "kc-pending-redirect"];

/** A backend that knows the person Keycloak signed in. */
function backendWithAccount() {
  const backend = createBackend();
  backend.answerWith("/auth/sso/signin", 200, { user: { id: "user-1" }, permissions: {} });
  return backend;
}

describe("the SSO callback after a sign-in by hand", () => {
  it("signs a person with an account in at once and sends the browser to the target", async () => {
    const backend = backendWithAccount();
    const storefront = createStorefront(backend, { [CALLBACK]: callback });
    const browser = createBrowser(SIGN_IN_STARTED);

    const answer = await browser.call(storefront, `${CALLBACK}?code=kc-code&state=state-1`);

    expect(answer.status).toBe(302);
    expect(answer.headers.get("location")).toBe("/checkout/7");
    expect(browser.cookies.get("access-token")).toBe(backend.token("kc-access", 1));
    expect(browser.cookies.get("refresh-token")).toBe(backend.token("kc-refresh", 1));
    expect(browser.cookies.get("auth-type")).toBe("keycloak");
    for (const name of PENDING) expect(browser.cookies.has(name)).toBe(false);
  });

  it("sends a person without an account to the registration, keeping the Keycloak session pending", async () => {
    const backend = createBackend(); // answers 404 to /auth/sso/signin
    const storefront = createStorefront(backend, { [CALLBACK]: callback });
    const browser = createBrowser(SIGN_IN_STARTED);

    const answer = await browser.call(storefront, `${CALLBACK}?code=kc-code&state=state-1`);

    expect(answer.status).toBe(302);
    expect(answer.headers.get("location")).toBe("/sso/register");
    expect(browser.cookies.get("kc-pending-token")).toBe(backend.token("kc-access", 1));
    expect(browser.cookies.get("kc-pending-refresh")).toBe(backend.token("kc-refresh", 1));
    expect(decodeURIComponent(browser.cookies.get("kc-pending-redirect") ?? "")).toBe("/checkout/7");
    expect(browser.cookies.has("access-token")).toBe(false);
  });
});

describe("the SSO callback of the silent check", () => {
  it("signs a person with an account in and sends the browser to the target, as before", async () => {
    const backend = backendWithAccount();
    const storefront = createStorefront(backend, { [CALLBACK]: callback });
    const browser = createBrowser(CHECK_STARTED);

    const answer = await browser.call(storefront, `${CALLBACK}?code=kc-code&state=silent_1`);

    expect(answer.status).toBe(302);
    expect(answer.headers.get("location")).toBe("/checkout/7");
    expect(browser.cookies.get("access-token")).toBe(backend.token("kc-access", 1));
    expect(browser.cookies.get("auth-type")).toBe("keycloak");
    for (const name of PENDING) expect(browser.cookies.has(name)).toBe(false);
  });

  it("leaves a person without an account signed out, without the registration", async () => {
    const storefront = createStorefront(createBackend(), { [CALLBACK]: callback });
    const browser = createBrowser(CHECK_STARTED);

    const answer = await browser.call(storefront, `${CALLBACK}?code=kc-code&state=silent_1`);

    expect(answer.headers.get("location")).toBe("/checkout/7");
    expect(browser.cookies.has("access-token")).toBe(false);
    for (const name of PENDING) expect(browser.cookies.has(name)).toBe(false);
  });
});

describe("the sign-out after a sign-in through Keycloak", () => {
  it("ends the Keycloak session too, so another account can sign in", async () => {
    const backend = backendWithAccount();
    const { default: logout } = await import("~~/server/api/auth/sso/logout.post");
    const storefront = createStorefront(backend, { [CALLBACK]: callback, "POST /api/auth/sso/logout": logout });
    const browser = createBrowser(SIGN_IN_STARTED);
    await browser.call(storefront, `${CALLBACK}?code=kc-code&state=state-1`);

    const answer = await browser.post(storefront, "/api/auth/sso/logout");

    expect(answer.status).toBe(200);
    expect(backend.state.keycloakLogouts).toEqual([backend.token("kc-refresh", 1)]);
    for (const name of ["access-token", "refresh-token", "auth-type"]) expect(browser.cookies.has(name)).toBe(false);
  });
});

describe("the old page /sso/confirm", () => {
  it.each(["/sso/confirm", "/sso/confirm/"])("%s sends the browser to /login", async (path) => {
    const { default: oldConfirm } = await import("~~/server/routes/sso/confirm.get");
    const storefront = createStorefront(createBackend(), { "/sso/confirm": oldConfirm });

    const answer = await createBrowser({}).call(storefront, path);

    expect(answer.status).toBe(302);
    expect(answer.headers.get("location")).toBe("/login");
  });
});
