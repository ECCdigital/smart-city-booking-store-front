import { describe, expect, it } from "vitest";
import { createBackend, createBrowser, createStorefront } from "./fixtures/tokenWorld";
import { isEmailNotVerified } from "~/utils/ssoRefusals.js";

/**
 * ECCdigital/tickets#1479: the backend binds an account by its e-mail only
 * when the identity provider confirmed it, else it answers 403 with
 * `code: "EMAIL_NOT_VERIFIED"`. The sign-in by hand then asks the person to
 * confirm the e-mail first; the silent check stays signed out without a word.
 */

const { default: callback } = await import("~~/server/api/auth/sso/callback.get");
const { default: register } = await import("~~/server/api/auth/sso/register.post");
const CALLBACK = "/api/auth/sso/callback";
const REGISTER = "/api/auth/sso/register";

/** The cookies the sign-in by hand sets before it sends the browser to Keycloak. */
const SIGN_IN_STARTED = { "kc-state": "state-1", "kc-code-verifier": "verifier-1", "kc-redirect": "/checkout/7" };
/** The cookies the silent check sets before it asks Keycloak. */
const CHECK_STARTED = { ...SIGN_IN_STARTED, "kc-state": "silent_1" };

const SESSION = ["access-token", "refresh-token", "auth-type"];
const PENDING = ["kc-pending-token", "kc-pending-refresh", "kc-pending-redirect"];

/** The backend's answer, as `smart-city-booking-backend` sends it (ECCdigital/tickets#1478). */
const EMAIL_NOT_VERIFIED = {
  success: false,
  message: "Email address not verified by the identity provider",
  code: "EMAIL_NOT_VERIFIED",
};

/** A backend that has an account with the token's e-mail, which Keycloak did not confirm. */
function backendWithUnconfirmedEmail() {
  const backend = createBackend();
  backend.answerWith("/auth/sso/signin", 403, EMAIL_NOT_VERIFIED);
  backend.answerWith("/auth/sso/signup", 403, EMAIL_NOT_VERIFIED);
  return backend;
}

describe("the SSO callback after a sign-in by hand, e-mail not confirmed", () => {
  it("sends the browser to the login with its own error, keeping the target", async () => {
    const storefront = createStorefront(backendWithUnconfirmedEmail(), { [CALLBACK]: callback });
    const browser = createBrowser(SIGN_IN_STARTED);

    const answer = await browser.call(storefront, `${CALLBACK}?code=kc-code&state=state-1`);

    expect(answer.status).toBe(302);
    expect(answer.headers.get("location")).toBe("/login?error=email_not_verified&redirect=%2Fcheckout%2F7");
    for (const name of [...SESSION, ...PENDING]) expect(browser.cookies.has(name)).toBe(false);
  });

  it("writes auth.sso rejected on info with email_not_verified", async () => {
    const storefront = createStorefront(backendWithUnconfirmedEmail(), { [CALLBACK]: callback });

    await createBrowser(SIGN_IN_STARTED).call(storefront, `${CALLBACK}?code=kc-code&state=state-1`);

    expect(storefront.lines().filter((line) => line.log_event === "auth.sso")).toEqual([
      expect.objectContaining({ level: 30, step: "callback", result: "rejected", reason: "email_not_verified" }),
    ]);
  });
});

describe("the SSO callback of the silent check, e-mail not confirmed", () => {
  it("leaves the person signed out and sends the browser to the target, without an error", async () => {
    const storefront = createStorefront(backendWithUnconfirmedEmail(), { [CALLBACK]: callback });
    const browser = createBrowser(CHECK_STARTED);

    const answer = await browser.call(storefront, `${CALLBACK}?code=kc-code&state=silent_1`);

    expect(answer.status).toBe(302);
    expect(answer.headers.get("location")).toBe("/checkout/7");
    for (const name of [...SESSION, ...PENDING]) expect(browser.cookies.has(name)).toBe(false);
    expect(storefront.lines().filter((line) => line.log_event === "auth.sso")).toEqual([]);
  });
});

describe("the registration through SSO, e-mail not confirmed", () => {
  /** The browser after a callback without an account: the Keycloak session pending. */
  const PENDING_SESSION = { "kc-pending-token": "kc-access-x", "kc-pending-refresh": "kc-refresh-x", "kc-pending-redirect": "/checkout/7" };

  it("hands the refusal on to the page, which shows the notice, and signs nobody in", async () => {
    const backend = backendWithUnconfirmedEmail();
    const storefront = createStorefront(backend, { [`POST ${REGISTER}`]: register });
    const browser = createBrowser(PENDING_SESSION);

    const answer = await browser.post(storefront, REGISTER, { legalAcceptance: { privacy: true } });

    expect(answer.status).toBe(403);
    expect(isEmailNotVerified({ statusCode: answer.status, data: answer.body })).toBe(true);
    for (const name of SESSION) expect(browser.cookies.has(name)).toBe(false);
    expect(backend.state.requests.map((r) => r.path)).toEqual(["/auth/sso/signup"]);
  });

  it("is no such refusal for any other failure of the registration", () => {
    expect(isEmailNotVerified({ statusCode: 409, data: { data: { error: "checkout.address_blacklisted" } } })).toBe(false);
    expect(isEmailNotVerified({ statusCode: 500, data: { data: "Internal server error" } })).toBe(false);
    expect(isEmailNotVerified(new Error("offline"))).toBe(false);
  });
});
