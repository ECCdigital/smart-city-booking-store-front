const CHECKOUT_REASON_BY_CHECK_TYPE = {
  "insufficient-lead-time": "checkout.insufficient_lead_time",
};

const GENERIC_CHECKOUT_REASONS = new Set([
  "unknown",
  "unknown_error",
  "checkout.unknown",
  "checkout.unknown_error",
]);

/**
 * Resolves a stable i18n key for a checkout API error payload.
 * Falls back from generic `reason` to `checkType` when the backend
 * has not yet mapped a dedicated reason code.
 */
export function resolveCheckoutErrorKey(error) {
  if (!error || typeof error !== "object") {
    return "checkout.unknown_error";
  }

  const reason = error.reason;
  if (
    typeof reason === "string" &&
    reason &&
    !GENERIC_CHECKOUT_REASONS.has(reason)
  ) {
    return reason;
  }

  const checkType = error.checkType;
  if (typeof checkType === "string" && CHECKOUT_REASON_BY_CHECK_TYPE[checkType]) {
    return CHECKOUT_REASON_BY_CHECK_TYPE[checkType];
  }

  if (typeof reason === "string" && reason) {
    return reason;
  }

  return "checkout.unknown_error";
}

/**
 * The reason of a new booking attempt for an offer the backend no longer
 * delivers: withdrawn, never existed or not reachable under the tenant
 * supervision. The backend deliberately names no cause.
 */
export const BOOKABLE_NOT_FOUND = "checkout.bookable_not_found";

/** The reason of an offer the check refused without naming a code. */
export const BOOKABLE_UNAVAILABLE = "checkout.bookable_unavailable";

/**
 * The reason of a checkout that refused an address on the blacklist.
 * The backend's answer carries the instance's
 * `mailAddress` in `params`, empty where the instance has none.
 */
export const ADDRESS_BLACKLISTED = "checkout.address_blacklisted";

/**
 * The instance's mail address of the refusal of an address on the
 * blacklist, trimmed; empty where the instance has none.
 *
 * @param {{ mailAddress?: string }|undefined} params The `params` of the refusal
 * @returns {string}
 */
export function addressBlacklistedContact(params) {
  return typeof params?.mailAddress === "string"
    ? params.mailAddress.trim()
    : "";
}

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The backend's error body of a failed BFF request, null when it sent none.
 * The BFF passes it on as the `data` of its own error envelope, which is the
 * `data` of the error `useApiClient` returns.
 */
export function backendErrorBodyOf(error) {
  const envelope = error?.data;
  if (!isRecord(envelope)) return null;
  return isRecord(envelope.data) ? envelope.data : null;
}

/**
 * The refusal of an address on the blacklist from the BFF's error, as the
 * registration answers it - the checkout's reason
 * with the instance's mail address: that address, trimmed, empty where the
 * instance has none; null for any other failure.
 *
 * @param {unknown} error The rejected `$fetch` of a BFF route
 * @returns {string|null}
 */
export function addressBlacklistedRefusalOf(error) {
  const body = backendErrorBodyOf(error);
  if (body?.error !== ADDRESS_BLACKLISTED) return null;
  return addressBlacklistedContact(body.params);
}

/**
 * The i18n key for a checkout request the backend refused with an error
 * status, null when the failure names no cause (an infrastructure error).
 * A 404 is an offer or tenant the backend no longer delivers; no distinction
 * between never existed, withdrawn and a tenant that is not public (pending
 * approval or declined).
 */
export function resolveCheckoutFailureKey(error) {
  const body = backendErrorBodyOf(error);
  if (body?.success === false && isRecord(body.error)) {
    return resolveCheckoutErrorKey(body.error);
  }
  return error?.statusCode === 404 ? BOOKABLE_NOT_FOUND : null;
}

/**
 * The general message of each stage of the checkout, for a failure without a
 * code or with a code that has no text: the check of the selection and the
 * completion of the booking.
 */
const GENERAL_MESSAGE = Object.freeze({
  check: "checkout.unknown_error",
  complete: "checkout.completion_failed",
});

const NO_REFUSAL = Object.freeze({ code: null, params: {} });

/** A code as its i18n key: with the prefix of the checkout, null for none. */
function codeOf(value) {
  if (typeof value !== "string" || !value) return null;
  const code = value.startsWith("checkout.") ? value : `checkout.${value}`;
  return code === GENERAL_MESSAGE.check ? null : code;
}

const paramsOf = (value) => (isRecord(value) ? value : {});

/**
 * The code and `params` of a refusal, from whatever form the checkout gets
 * it in: the `error` of a v2 answer (`{ reason, checkType, params }`), a
 * whole answer (`{ success: false, error }`), the rejected `$fetch` of a BFF
 * route (the backend's body inside, a 404 for an offer the backend no longer
 * delivers), or an older body that names its code as `code` or `error`.
 *
 * @param {unknown} failure
 * @returns {{ code: string|null, params: object }}
 */
export function checkoutRefusalOf(failure) {
  if (!isRecord(failure)) return NO_REFUSAL;
  if (
    typeof failure.reason === "string" ||
    typeof failure.checkType === "string"
  ) {
    return {
      code: codeOf(resolveCheckoutErrorKey(failure)),
      params: paramsOf(failure.params),
    };
  }
  if (isRecord(failure.error)) return checkoutRefusalOf(failure.error);

  const body = backendErrorBodyOf(failure);
  if (body) {
    const refusal = checkoutRefusalOf(body);
    if (refusal.code) return refusal;
  }
  if (failure.statusCode === 404) {
    return { code: BOOKABLE_NOT_FOUND, params: {} };
  }
  const named = [failure.code, failure.error].find(
    (value) => typeof value === "string" && value,
  );
  return named
    ? { code: codeOf(named), params: paramsOf(failure.params) }
    : NO_REFUSAL;
}

/**
 * The message of a refused or failed checkout, the one place that makes it:
 * the code, what happened (`cause`) and what the booker can do (`action`),
 * and both as one `text`. Each code of the backend's `CHECKOUT_REASONS`
 * (`shared/checkoutReasons.json`) has a text of its own; a failure without a
 * code, or with one that has no text, gets the general message of its stage.
 *
 * @param {unknown} failure Any form `checkoutRefusalOf` reads
 * @param {{ t: Function, te: Function }} i18n The functions of vue-i18n
 * @param {{ stage?: "check"|"complete", fallback?: string }} [options] The
 *   check of the selection (default) or the completion of the booking; the
 *   code of a failure without a `reason`
 * @returns {{ code: string|null, params: object, cause: string, action: string, text: string }}
 */
export function checkoutErrorMessage(
  failure,
  { t, te },
  { stage = "check", fallback = null } = {},
) {
  const { code: named, params } = checkoutRefusalOf(failure);
  const hasReason =
    isRecord(failure) && typeof failure.reason === "string" && failure.reason;
  const code = named ?? (hasReason ? null : codeOf(fallback));
  const key =
    code && te(`${code}.cause`)
      ? code
      : (GENERAL_MESSAGE[stage] ?? GENERAL_MESSAGE.check);
  const values =
    code === ADDRESS_BLACKLISTED
      ? {
          ...params,
          contact:
            addressBlacklistedContact(params) ||
            t("checkout.address_blacklisted_operator"),
        }
      : params;
  const cause = t(`${key}.cause`, values);
  const action = t(`${key}.action`, values);
  return { code, params, cause, action, text: `${cause} ${action}` };
}

/**
 * A message after the name it belongs to, such as an offer or the fields of
 * an upload; the message alone without a name.
 *
 * @param {unknown} name
 * @param {string} text
 * @returns {string}
 */
export function labelled(name, text) {
  const label = name == null ? "" : String(name).trim();
  return label ? `${label}: ${text}` : text;
}

/** The reason of a series whose refused dates name different codes. */
export const GROUP_BOOKING_PARTIAL_FAILURE =
  "checkout.group_booking_partial_failure";

/**
 * The refusal a series shows above its dates: the code and `params` of its
 * refused dates where they all name the same code, otherwise how many of its
 * dates the backend refused.
 *
 * @param {Array<{ reason?: string, params?: object }>} refused The refused dates
 * @param {number} totalCount How many dates the series has
 * @returns {{ reason: string, params: object }|null} Null where none is refused
 */
export function seriesRefusalOf(refused, totalCount) {
  if (!Array.isArray(refused) || refused.length === 0) return null;
  const [first, ...rest] = refused.map(checkoutRefusalOf);
  if (first.code && rest.every(({ code }) => code === first.code)) {
    return { reason: first.code, params: first.params };
  }
  return {
    reason: GROUP_BOOKING_PARTIAL_FAILURE,
    params: { invalidCount: refused.length, totalCount },
  };
}
