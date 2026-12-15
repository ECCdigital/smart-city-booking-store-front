/**
 * Whether the storefront asks Keycloak silently (`prompt=none`) for a
 * session, kept free of Vue so it can be tested on its own.
 */

import { needsNoSignIn } from "~/utils/addressKey.js";

/** Pages of their own flow, where a silent check would get in the way. */
const SKIPPED_PATHS = ["/sso/", "/register", "/password"];

export interface SilentSsoCheckState {
  /** The route's path, without query. */
  path: string;
  /** `NUXT_PUBLIC_SILENT_SSO_ENABLED`. */
  enabled: boolean;
  loggedIn: boolean;
  /** The cookie `auth-type`, set once a person signed in. */
  authType: unknown;
  /** The instance offers sign-in through Keycloak. */
  instanceSsoEnabled: boolean;
  /** The cookie `sso-silent-checked` is set: checked within 5 minutes. */
  alreadyChecked: boolean;
}

/**
 * `true` when the silent check is due. It runs on `/login` too, so a link
 * there signs a person with a Keycloak session in without a click; the
 * cookie `sso-silent-checked` keeps it from asking again in a loop. The pages
 * a cancellation link opens need no sign-in, and their key stays out of the
 * return target.
 */
export function silentSsoCheckDue(state: SilentSsoCheckState): boolean {
  if (!state.enabled || !state.instanceSsoEnabled) return false;
  if (state.loggedIn || state.authType || state.alreadyChecked) return false;
  if (needsNoSignIn(state.path)) return false;
  return !SKIPPED_PATHS.some((p) => state.path.startsWith(p));
}
