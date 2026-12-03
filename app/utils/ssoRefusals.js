import { backendErrorBodyOf } from "~/utils/checkoutErrors.js";
import { EMAIL_NOT_VERIFIED } from "~~/shared/utils/ssoAccountCodes";

/**
 * Whether the backend refused an SSO step because an account has the
 * token's e-mail, which the identity provider did not confirm
 * (ECCdigital/tickets#1479). The person has to confirm it there first.
 *
 * @param {unknown} error The rejected `$fetch` of a BFF route
 * @returns {boolean}
 */
export function isEmailNotVerified(error) {
  return backendErrorBodyOf(error)?.code === EMAIL_NOT_VERIFIED;
}
