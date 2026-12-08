/**
 * Shared-session cookie helpers — keep flags aligned with Admin BFF
 * (`bff/src/cookieContract.js` / `bff/src/cookies.js`).
 */

import type { H3Event } from "h3";

const SECURE = process.env.NODE_ENV === "production";

export function authCookieOptions(maxAge: number, httpOnly = true) {
  return {
    httpOnly,
    secure: SECURE,
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

const ACCESS_TOKEN_MAX_AGE = 60 * 60 * 24;
const REFRESH_TOKEN_MAX_AGE = 60 * 60 * 24 * 7;

/**
 * Sets the cookies of a session signed in through Keycloak: the tokens and
 * `auth-type` `keycloak`, which the browser reads.
 */
export function setKeycloakSessionCookies(
  event: H3Event,
  accessToken: string,
  refreshToken?: string,
) {
  setCookie(event, "access-token", accessToken, authCookieOptions(ACCESS_TOKEN_MAX_AGE));
  if (refreshToken) {
    setCookie(event, "refresh-token", refreshToken, authCookieOptions(REFRESH_TOKEN_MAX_AGE));
  }
  setCookie(event, "auth-type", "keycloak", authCookieOptions(REFRESH_TOKEN_MAX_AGE, false));
}

/** Clear with the same path/sameSite/secure used when setting — required across apps. */
export function clearAuthCookies(event: H3Event) {
  const base = {
    path: "/",
    sameSite: "lax" as const,
    secure: SECURE,
  };
  deleteCookie(event, "access-token", { ...base, httpOnly: true });
  deleteCookie(event, "refresh-token", { ...base, httpOnly: true });
  deleteCookie(event, "auth-type", { ...base, httpOnly: false });
}
