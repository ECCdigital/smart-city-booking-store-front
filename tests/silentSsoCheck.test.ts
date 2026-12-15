import { describe, expect, it } from "vitest";

import { silentSsoCheckDue } from "~/utils/silentSsoCheck";

/**
 * ECCdigital/tickets#1475: the silent check also runs on `/login`, so the
 * „Login“ link of the Guben Cockpit, a bookmark or any link to `/login` signs
 * a person with a Keycloak session in without a click.
 */

/** Everything in place for the check: only the one field under test differs. */
const DUE = {
  path: "/",
  enabled: true,
  loggedIn: false,
  authType: null,
  instanceSsoEnabled: true,
  alreadyChecked: false,
};

describe("silentSsoCheckDue", () => {
  it.each(["/", "/login", "/login/"])("runs on %s", (path) => {
    expect(silentSsoCheckDue({ ...DUE, path })).toBe(true);
  });

  it.each(["/register", "/register/verify", "/password", "/password/reset", "/sso/register", "/sso/confirm"])(
    "does not run on %s",
    (path) => {
      expect(silentSsoCheckDue({ ...DUE, path })).toBe(false);
    },
  );

  it.each([
    "/cancellation/tenant1/B-1",
    "/cancellation/tenant1/B-1/confirm",
    "/t/tenant1/cancellation/tenant1/B-1",
  ])("does not run on %s, whose address carries the guest's key", (path) => {
    expect(silentSsoCheckDue({ ...DUE, path })).toBe(false);
  });

  it("still runs on the withdrawal form, which its owner signs in to", () => {
    expect(silentSsoCheckDue({ ...DUE, path: "/withdrawal/tenant1/B-1" })).toBe(
      true,
    );
  });

  it("does not run on /login when the setting is off", () => {
    expect(silentSsoCheckDue({ ...DUE, path: "/login", enabled: false })).toBe(false);
  });

  it("does not run again while the cookie sso-silent-checked is set", () => {
    expect(silentSsoCheckDue({ ...DUE, path: "/login", alreadyChecked: true })).toBe(false);
  });

  it("does not run for a person signed in", () => {
    expect(silentSsoCheckDue({ ...DUE, path: "/login", loggedIn: true })).toBe(false);
  });

  it("does not run when the cookie auth-type is set", () => {
    expect(silentSsoCheckDue({ ...DUE, path: "/login", authType: "keycloak" })).toBe(false);
  });

  it("does not run when the instance has no SSO", () => {
    expect(silentSsoCheckDue({ ...DUE, path: "/login", instanceSsoEnabled: false })).toBe(false);
  });
});

describe("the callback of the silent check on /login", () => {
  const CALLBACK = "/api/auth/sso/callback";
  /** The cookies the silent check sets on /login before it asks Keycloak. */
  const CHECK_STARTED = {
    "kc-state": "silent_1",
    "kc-code-verifier": "verifier-1",
    "kc-redirect": encodeURIComponent("/login?redirect=/account"),
  };

  it.each(["login_required", "interaction_required"])(
    "sends the browser back to /login with its return target and no error on %s",
    async (error) => {
      const { createBackend, createBrowser, createStorefront } = await import("./fixtures/tokenWorld");
      const { default: callback } = await import("~~/server/api/auth/sso/callback.get");
      const storefront = createStorefront(createBackend(), { [CALLBACK]: callback });
      const browser = createBrowser(CHECK_STARTED);

      const answer = await browser.call(storefront, `${CALLBACK}?error=${error}&state=silent_1`);

      expect(answer.status).toBe(302);
      expect(answer.headers.get("location")).toBe("/login?redirect=/account");
      expect(browser.cookies.has("access-token")).toBe(false);
    },
  );
});
