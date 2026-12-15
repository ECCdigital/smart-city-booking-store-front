import {
  REASON_REQUIRED,
  USER_CANCELLATION_DISABLED,
} from "~/utils/bookingCancellation.js";
import { backendErrorBodyOf } from "~/utils/checkoutErrors.js";
import { readLinkedBooking } from "~/utils/linkedBooking.js";

/**
 * The cancellation request of whoever holds the link of a booking mail. It
 * cancels nothing yet: the booking keeps its state until the link of a second
 * mail confirms the request. The direct cancellation in the account is
 * `bookingCancellation.js`.
 */

/** Why a booking cannot be cancelled, as the backend's view names it. */
export const BLOCKED_REASON = Object.freeze({
  CANCELLED: "cancelled",
  REJECTED: "rejected",
  WITHDRAWN: "withdrawn",
  /** The end of the event, else of the booking, has passed. */
  ENDED: "ended",
  /** The tenant's cancellation policy forbids it. */
  POLICY: "policy",
});

const BLOCKED_REASONS = Object.values(BLOCKED_REASON);

/** The reason as one of `BLOCKED_REASON`, `null` for none and one unknown. */
export function readBlockedReason(reason) {
  return BLOCKED_REASONS.includes(reason) ? reason : null;
}

/** The preview, or `null` for one without the amounts to show. */
export function readRefundPreview(preview) {
  const amounts = [
    preview?.originalAmountEur,
    preview?.refundAmountEur,
    preview?.cancellationFeeEur,
  ];
  return amounts.every(Number.isFinite) ? preview : null;
}

/**
 * The backend's view of the booking, read into what the page shows; `null`
 * for an answer that names no booking. A booking counts as cancellable only
 * where the view says so. `blockedReason` is one of `BLOCKED_REASON`, or
 * `null` for one this storefront does not know.
 *
 * @param {Record<string, unknown> | null} answer
 */
export function readCancellationView(answer) {
  const booking = readLinkedBooking(answer?.booking);
  if (!booking) {
    return null;
  }
  return {
    booking,
    tenantName: typeof answer.tenantName === "string" ? answer.tenantName : "",
    paid: answer.paid === true,
    cancellable: answer.cancellable === true,
    blockedReason: readBlockedReason(answer.blockedReason),
    contactHint:
      typeof answer.contactHint === "string" ? answer.contactHint.trim() : "",
    refundPreview: readRefundPreview(answer.refundPreview),
    openRequest: answer.openRequest === true,
  };
}

/**
 * The i18n keys that say why the booking cannot be cancelled, with words of
 * their own for a reason unknown (`null`). The policy's are the dialog's.
 *
 * @param {string | null} reason One of `BLOCKED_REASON`
 * @returns {{ titleKey: string, textKey: string }}
 */
export function blockedTextsOf(reason) {
  if (reason === BLOCKED_REASON.POLICY) {
    return {
      titleKey: "booking.cancellation.blockedTitle",
      textKey: "booking.cancellation.blockedText",
    };
  }
  const key = `booking.cancellationRequest.blocked.${reason ?? "unknown"}`;
  return { titleKey: `${key}.title`, textKey: `${key}.text` };
}

/**
 * What a refused cancellation request means for the page:
 * - `invalidLink`: the token does not count, or there is no such booking (404)
 * - `blocked`: the booking cannot be cancelled, or no longer (403 with the
 *   policy's code, 409); `reason` as far as the code names it. The view,
 *   read again, names it for sure.
 * - `field`: the backend's own check of a field (400), with the field
 */
export const CANCELLATION_REQUEST_FAILURE = Object.freeze({
  INVALID_LINK: "invalidLink",
  BLOCKED: "blocked",
  FIELD: "field",
});

/** The backend's 400 codes and the field each lands on. */
const FIELD_CODES = Object.freeze({
  [REASON_REQUIRED]: ["reason", "booking.cancellation.reasonRequired"],
  iban_invalid: ["iban", "booking.cancellation.ibanInvalid"],
  bic_invalid: ["bic", "booking.cancellation.bicInvalid"],
});

/**
 * The failure a refused BFF request names, `null` for everything else: the
 * form then stays and can be sent again.
 *
 * @returns {{ kind: string, reason?: string | null, field?: string, messageKey?: string } | null}
 */
export function resolveCancellationRequestFailure(error) {
  const status = error?.statusCode;
  const code = backendErrorBodyOf(error)?.code;

  if (status === 404) {
    return { kind: CANCELLATION_REQUEST_FAILURE.INVALID_LINK };
  }
  if (status === 403 && code === USER_CANCELLATION_DISABLED) {
    return {
      kind: CANCELLATION_REQUEST_FAILURE.BLOCKED,
      reason: BLOCKED_REASON.POLICY,
    };
  }
  if (status === 409) {
    return {
      kind: CANCELLATION_REQUEST_FAILURE.BLOCKED,
      reason: code === "booking_ended" ? BLOCKED_REASON.ENDED : null,
    };
  }
  if (status === 400 && Object.hasOwn(FIELD_CODES, code ?? "")) {
    const [field, messageKey] = FIELD_CODES[code];
    return { kind: CANCELLATION_REQUEST_FAILURE.FIELD, field, messageKey };
  }
  return null;
}
