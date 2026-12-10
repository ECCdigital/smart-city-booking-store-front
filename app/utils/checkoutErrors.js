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

/** The reasons of a period shorter or longer than the offer allows. */
export const DURATION_TOO_SHORT = "checkout.duration_too_short";
export const DURATION_TOO_LONG = "checkout.duration_too_long";

/**
 * The reason of a period whose end is not after its start: the storefront
 * finds it before the backend could.
 */
export const END_BEFORE_START = "checkout.end_before_start";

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

const positiveOf = (value) => {
  const number = Number(value);
  return value != null && Number.isFinite(number) && number > 0 ? number : null;
};

/**
 * The limits of the duration the offers allow together, in hours as the
 * backend keeps them on an offer: the longest of their minimum durations and
 * the shortest of their maximum durations; without either where none sets it.
 *
 * @param {...({ minBookingDuration?: number, maxBookingDuration?: number }|null|undefined)} bookables
 * @returns {{ minBookingDuration?: number, maxBookingDuration?: number }}
 */
export function durationLimitsOf(...bookables) {
  const limits = {};
  for (const bookable of bookables) {
    const min = positiveOf(bookable?.minBookingDuration);
    const max = positiveOf(bookable?.maxBookingDuration);
    if (min !== null) {
      limits.minBookingDuration = Math.max(limits.minBookingDuration ?? 0, min);
    }
    if (max !== null) {
      limits.maxBookingDuration = Math.min(
        limits.maxBookingDuration ?? Infinity,
        max,
      );
    }
  }
  return limits;
}

const DURATION_LIMIT_KEYS = Object.freeze({
  [DURATION_TOO_SHORT]: ["minDurationMinutes", "minBookingDuration"],
  [DURATION_TOO_LONG]: ["maxDurationMinutes", "maxBookingDuration"],
});

/**
 * The limit a refusal of the duration names, in minutes: the one the backend
 * sends (`minDurationMinutes`, `maxDurationMinutes`), else the one of the
 * offer in hours (`minBookingDuration`, `maxBookingDuration`); null for
 * any other refusal or without a limit.
 */
function durationLimitMinutes(code, params) {
  const [minutesKey, hoursKey] = DURATION_LIMIT_KEYS[code] ?? [];
  if (!minutesKey) return null;
  const minutes = positiveOf(params[minutesKey]);
  if (minutes !== null) return Math.round(minutes);
  const hours = positiveOf(params[hoursKey]);
  return hours === null ? null : Math.round(hours * 60);
}

/** A duration in minutes as words: its hours and minutes, as it has them. */
function durationText(minutes, t) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [
    hours > 0 ? t("checkout.duration.hours", hours) : null,
    rest > 0 ? t("checkout.duration.minutes", rest) : null,
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * The cause of a message: for a refusal of the duration with the limit where
 * it knows one (`causeWithLimit`).
 */
function causeOf(key, code, values, { t, te }) {
  const limit = key === code ? durationLimitMinutes(code, values) : null;
  return limit && te(`${key}.causeWithLimit`)
    ? t(`${key}.causeWithLimit`, {
        ...values,
        duration: durationText(limit, t),
      })
    : t(`${key}.cause`, values);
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

/** The code of a failure the backend did not expect. */
const UNKNOWN = "checkout.unknown";
const PAYMENT_FAILED = "checkout.payment_failed";
const PAYMENT_PROVIDER_UNAVAILABLE = "checkout.payment_provider_unavailable";
const LOCKER_UNAVAILABLE = "checkout.locker_unavailable";

/**
 * The codes of a technical failure: nothing the booker can change, so the
 * message hands out the provider's contact to ask.
 */
const CONTACT_CODES = new Set([
  UNKNOWN,
  PAYMENT_FAILED,
  PAYMENT_PROVIDER_UNAVAILABLE,
]);

/**
 * The codes of a payment that could not start after the booking was
 * created: where the backend names the booking, the message says it stands
 * and its payment is open.
 */
const AFTER_BOOKING_CODES = new Set([
  PAYMENT_FAILED,
  PAYMENT_PROVIDER_UNAVAILABLE,
  LOCKER_UNAVAILABLE,
]);

/** The message of a booking that stands while its payment is open. */
export const BOOKED_PAYMENT_OPEN = "checkout.booked_payment_open";

const nonEmptyString = (value) =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : null;

/**
 * The numbers of the bookings a failed payment start names in its `params`:
 * `bookingIds` of a series, `bookingId` of a single booking; empty without.
 *
 * @param {object} params The `params` of the refusal
 * @returns {string[]}
 */
export function bookingIdsOf(params) {
  const ids = Array.isArray(params?.bookingIds)
    ? params.bookingIds
    : [params?.bookingId];
  return ids
    .map((id) => (typeof id === "number" ? String(id) : nonEmptyString(id)))
    .filter(Boolean);
}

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
 * @param {{ stage?: "check"|"complete", fallback?: string, contact?: object|null }} [options] The
 *   check of the selection (default) or the completion of the booking; the
 *   code of a failure without a `reason`; the provider's contact of
 *   `providerContactOf`, which the action names where it asks to contact
 *   the provider
 * A technical failure (`checkout.unknown`, a payment that could not start,
 * the general message) asks to contact the provider: `contactProvider`.
 * The action names the provider with its contact in the sentence
 * (`{provider}`): `provider` holds that phrase in parts, for a page that
 * links phone and mail; `actionKey` is the action's i18n key.
 * A payment that could not start after the booking was created names the
 * booking numbers instead of the code's own text, says the payment is open
 * and asks to contact the provider as well.
 *
 * @returns {{ code: string|null, params: object, cause: string, action: string, actionKey: string, provider: ProviderPhrase, bookingIds: string[], contactProvider: boolean, text: string }}
 */
export function checkoutErrorMessage(
  failure,
  { t, te },
  { stage = "check", fallback = null, contact = null } = {},
) {
  const provider = providerPhraseOf(contact, t);
  const { code: named, params } = checkoutRefusalOf(failure);
  const hasReason =
    isRecord(failure) && typeof failure.reason === "string" && failure.reason;
  const code = named ?? (hasReason ? null : codeOf(fallback));
  const bookingIds = AFTER_BOOKING_CODES.has(code) ? bookingIdsOf(params) : [];
  if (bookingIds.length > 0) {
    const values = {
      ...params,
      bookings: bookingIds.join(", "),
      provider: provider.text,
    };
    return withText({
      code,
      params,
      cause: t(`${BOOKED_PAYMENT_OPEN}.cause`, values, bookingIds.length),
      action: t(`${BOOKED_PAYMENT_OPEN}.action`, values),
      actionKey: `${BOOKED_PAYMENT_OPEN}.action`,
      provider,
      bookingIds,
      contactProvider: true,
    });
  }

  const general = !(code && te(`${code}.cause`));
  const key = general
    ? (GENERAL_MESSAGE[stage] ?? GENERAL_MESSAGE.check)
    : code;
  const values =
    code === ADDRESS_BLACKLISTED
      ? {
          ...params,
          contact:
            addressBlacklistedContact(params) ||
            t("checkout.address_blacklisted_operator"),
        }
      : { ...params, provider: provider.text };
  return withText({
    code,
    params,
    cause: causeOf(key, code, values, { t, te }),
    action: t(`${key}.action`, values),
    actionKey: `${key}.action`,
    provider,
    bookingIds,
    contactProvider: general || CONTACT_CODES.has(code),
  });
}

/** The message with its `text`: cause and action. */
function withText(message) {
  return { ...message, text: `${message.cause} ${message.action}` };
}

const trimmed = (value) => (typeof value === "string" ? value.trim() : "");

/**
 * The general contact of the provider (the tenant) a failed completion hands
 * out: its name, contact person, phone and mail; null where the tenant names
 * neither phone nor mail, since a name alone cannot be asked.
 *
 * @param {{ name?: string, contactName?: string, phone?: string, mail?: string }|null|undefined} tenant
 * @returns {{ name: string, contactName: string, phone: string, mail: string }|null}
 */
export function providerContactOf(tenant) {
  const contact = {
    name: trimmed(tenant?.name),
    contactName: trimmed(tenant?.contactName),
    phone: trimmed(tenant?.phone),
    mail: trimmed(tenant?.mail),
  };
  return contact.phone || contact.mail ? contact : null;
}

/**
 * @typedef {Object} ProviderPhrase
 * @property {string} base The provider, with its name where it has one
 *   ("den Anbieter Testmandant")
 * @property {Array<{ text: string, href: string|null }>} details Contact
 *   person, phone and mail, each a link where it can be one
 * @property {string} text The whole phrase as text: the base and the details
 *   in brackets ("den Anbieter Testmandant (Ansprechperson: …, …, …)")
 */

/**
 * The provider as an action names it, with its general contact in brackets:
 * „den Anbieter Testmandant (Ansprechperson: Marvin Anders, 04641 / 78 58,
 * info@example.test)“. Without a contact it is the provider alone („den
 * Anbieter“); what the provider does not name is left out.
 *
 * @param {ReturnType<typeof providerContactOf>} contact
 * @param {Function} t The `t` of vue-i18n
 * @returns {ProviderPhrase}
 */
export function providerPhraseOf(contact, t) {
  const base = contact?.name
    ? t("checkout.provider_contact.named", { name: contact.name })
    : t("checkout.provider_contact.plain");
  const details = contact
    ? [
        contact.contactName && {
          text: t("checkout.provider_contact.contact_person", {
            name: contact.contactName,
          }),
          href: null,
        },
        contact.phone && { text: contact.phone, href: telHrefOf(contact.phone) },
        contact.mail && { text: contact.mail, href: `mailto:${contact.mail}` },
      ].filter(Boolean)
    : [];
  const text = details.length
    ? `${base} (${details.map((detail) => detail.text).join(", ")})`
    : base;
  return { base, details, text };
}

/**
 * A phone number as a `tel:` link: its digits and a leading plus, without
 * the spaces, slashes, dashes and the `(0)` of an international number
 * people write it with.
 *
 * @param {string} phone
 * @returns {string}
 */
export function telHrefOf(phone) {
  const number = trimmed(phone)
    .replace(/\(0\)/g, "")
    .replace(/(?!^\+)[^\d]/g, "");
  return `tel:${number}`;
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
