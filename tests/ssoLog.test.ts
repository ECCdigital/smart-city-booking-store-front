import { describe, expect, it } from "vitest";
import { createBackend, createBrowser, createStorefront } from "./fixtures/tokenWorld";

/**
 * ECCdigital/tickets#1455: a step of the sign-in through Keycloak writes
 * `auth.sso` only when it fails, with its `step`. Keycloak refusing it is
 * `rejected` on info, with Keycloak's code in `reason`; anything else is
 * `failed` on error.
 */

const { default: callback } = await import("~~/server/api/auth/sso/callback.get");
const CALLBACK = "/api/auth/sso/callback";

/** The cookies the sign-in sets before it sends the browser to Keycloak. */
const SIGN_IN_STARTED = { "kc-state": "state-1", "kc-code-verifier": "verifier-1", "kc-redirect": "/checkout/7" };

function ssoLines(lines: Record<string, unknown>[]) {
  return lines.filter((line) => line.log_event === "auth.sso");
}

describe("the SSO callback", () => {
  it("writes auth.sso rejected on info with Keycloak's invalid_grant when the code is refused", async () => {
    const backend = createBackend();
    const storefront = createStorefront(backend, { [CALLBACK]: callback });

    const answer = await createBrowser(SIGN_IN_STARTED).call(storefront, `${CALLBACK}?code=stale&state=state-1`);

    expect(answer.status).toBe(302);
    expect(answer.headers.get("location")).toMatch(/^\/login\?error=sso_failed/);
    expect(storefront.lines()).toEqual([
      expect.objectContaining({
        level: 30,
        log_event: "auth.sso",
        step: "callback",
        result: "rejected",
        reason: "invalid_grant",
        request_id: answer.headers.get("x-request-id"),
      }),
    ]);
  });

  it("writes auth.sso rejected with Keycloak's code when the person cancels at Keycloak", async () => {
    const storefront = createStorefront(createBackend(), { [CALLBACK]: callback });

    await createBrowser(SIGN_IN_STARTED).call(storefront, `${CALLBACK}?error=access_denied&state=state-1`);

    expect(storefront.lines()).toEqual([
      expect.objectContaining({ level: 30, log_event: "auth.sso", step: "callback", result: "rejected", reason: "access_denied" }),
    ]);
  });

  it("writes nothing when the sign-in goes through", async () => {
    const storefront = createStorefront(createBackend(), { [CALLBACK]: callback });

    const answer = await createBrowser(SIGN_IN_STARTED).call(storefront, `${CALLBACK}?code=kc-code&state=state-1`);

    expect(answer.headers.get("location")).toBe("/sso/register");
    expect(storefront.lines()).toEqual([]);
  });

  it("writes auth.sso rejected with invalid_state when the state does not match the sign-in's", async () => {
    const storefront = createStorefront(createBackend(), { [CALLBACK]: callback });

    await createBrowser(SIGN_IN_STARTED).call(storefront, `${CALLBACK}?code=kc-code&state=forged`);

    expect(ssoLines(storefront.lines())).toEqual([
      expect.objectContaining({ level: 30, step: "callback", result: "rejected", reason: "invalid_state" }),
    ]);
  });

  it("writes nothing when the silent check finds no session at Keycloak", async () => {
    const storefront = createStorefront(createBackend(), { [CALLBACK]: callback });

    await createBrowser({ ...SIGN_IN_STARTED, "kc-state": "silent_1" }).call(
      storefront,
      `${CALLBACK}?error=login_required&state=silent_1`,
    );

    expect(storefront.lines()).toEqual([]);
  });

  it("writes auth.sso failed on error when Keycloak breaks down", async () => {
    const backend = createBackend();
    backend.answerWith("/realms/city/protocol/openid-connect/token", 500, { error: "unknown_error" });
    const storefront = createStorefront(backend, { [CALLBACK]: callback });

    await createBrowser(SIGN_IN_STARTED).call(storefront, `${CALLBACK}?code=kc-code&state=state-1`);

    expect(storefront.lines()).toEqual([
      expect.objectContaining({ level: 50, log_event: "auth.sso", step: "callback", result: "failed", err_code: "internal_error" }),
    ]);
  });

  it("leaves the line to api.call when Keycloak cannot be reached", async () => {
    const backend = createBackend();
    const storefront = createStorefront(backend, { [CALLBACK]: callback });
    const browser = createBrowser(SIGN_IN_STARTED);
    // The Keycloak config is at hand from an earlier sign-in.
    await browser.call(storefront, `${CALLBACK}?code=kc-code&state=state-1`);
    backend.state.down = true;

    await createBrowser(SIGN_IN_STARTED).call(storefront, `${CALLBACK}?code=kc-code&state=state-1`);

    expect(storefront.lines()).toEqual([
      expect.objectContaining({ level: 50, log_event: "api.call", err_code: "backend_unreachable" }),
    ]);
  });
});

const { default: permissionsRoute } = await import(
  "~~/server/api/checkout/[bookableID]/permissions.get.js"
);
const PERMISSIONS = "/api/checkout/bookable-1/permissions?tenantID=tenant-1";
const permissions = { "/api/checkout/:bookableID/permissions": permissionsRoute };

describe("the renewal of a token", () => {
  it("writes auth.sso rejected with step token when Keycloak refuses the refresh token", async () => {
    const backend = createBackend();
    backend.revokeRefreshTokens();
    const storefront = createStorefront(backend, permissions);

    const answer = await createBrowser(backend.expiredSession("keycloak")).call(storefront, PERMISSIONS);

    expect(answer.status).toBe(401);
    expect(storefront.lines()).toEqual([
      expect.objectContaining({ level: 30, log_event: "auth.sso", step: "token", result: "rejected", reason: "invalid_grant" }),
      expect.objectContaining({ level: 30, log_event: "http.request", http_status: 401 }),
    ]);
  });

  it("writes no line of its own when the API refuses a refresh token of its own", async () => {
    const backend = createBackend();
    backend.revokeRefreshTokens();
    const storefront = createStorefront(backend, permissions);

    const answer = await createBrowser(backend.expiredSession()).call(storefront, PERMISSIONS);

    expect(answer.status).toBe(401);
    expect(storefront.lines()).toEqual([
      expect.objectContaining({ level: 30, log_event: "http.request", http_status: 401 }),
    ]);
  });

  it("writes nothing when the renewal goes through", async () => {
    const backend = createBackend();
    const storefront = createStorefront(backend, permissions);

    const answer = await createBrowser(backend.expiredSession("keycloak")).call(storefront, PERMISSIONS);

    expect(answer.status).toBe(200);
    expect(storefront.lines()).toEqual([]);
  });
});

const { default: logout } = await import("~~/server/api/auth/sso/logout.post");
const { default: changeUser } = await import("~~/server/api/auth/sso/change-user.get");
const KEYCLOAK_LOGOUT = "/realms/city/protocol/openid-connect/logout";

describe("the end of a Keycloak session", () => {
  it("writes auth.sso rejected with step logout when Keycloak refuses the sign-out", async () => {
    const backend = createBackend();
    backend.answerWith(KEYCLOAK_LOGOUT, 400, { error: "invalid_grant", error_description: "Session not active" });
    const storefront = createStorefront(backend, { "POST /api/auth/sso/logout": logout });

    const answer = await createBrowser(backend.expiredSession("keycloak")).post(storefront, "/api/auth/sso/logout");

    expect(answer.status).toBe(200);
    expect(storefront.lines()).toEqual([
      expect.objectContaining({ level: 30, log_event: "auth.sso", step: "logout", result: "rejected", reason: "invalid_grant" }),
    ]);
  });

  it("writes auth.sso failed on error with step change_user when Keycloak breaks down", async () => {
    const backend = createBackend();
    backend.answerWith(KEYCLOAK_LOGOUT, 503, null);
    const storefront = createStorefront(backend, { "/api/auth/sso/change-user": changeUser });

    const answer = await createBrowser({ "kc-pending-refresh": backend.token("kc-refresh", 1) }).call(
      storefront,
      "/api/auth/sso/change-user?redirect=/checkout/7",
    );

    expect(answer.status).toBe(302);
    expect(storefront.lines()).toEqual([
      expect.objectContaining({ level: 50, log_event: "auth.sso", step: "change_user", result: "failed", err_code: "http_503" }),
    ]);
  });

  it("writes nothing when the sign-out goes through", async () => {
    const backend = createBackend();
    const storefront = createStorefront(backend, { "POST /api/auth/sso/logout": logout });

    await createBrowser(backend.expiredSession("keycloak")).post(storefront, "/api/auth/sso/logout");

    expect(storefront.lines()).toEqual([]);
  });
});
