import {
  BOOKING_STATUS,
  isFreeBooking,
  resolveBookingStatus,
} from "~/utils/bookingStatus.js";
import { backendErrorBodyOf } from "~/utils/checkoutErrors.js";
import { isOnlinePaymentProvider } from "~~/shared/utils/paymentProvider";

/**
 * Whether the booking details offer the payment link:
 * the booking awaits its online payment - approved, priced, not paid, paid
 * over pmPayment, GiroCockpit or ePayBL, as in the checkout. A requested,
 * cancelled, rejected or withdrawn booking is not `payment_due`, so it
 * offers none; neither does the invoice (also stored as 1 or "1") or an
 * unknown provider.
 * @param {import("~/utils/bookingStatus.js").StatusBooking & { paymentProvider?: string | number }} booking
 * @returns {boolean}
 */
export function offersPaymentLink(booking) {
  if (isFreeBooking(booking)) {
    return false;
  }
  if (resolveBookingStatus(booking) !== BOOKING_STATUS.PAYMENT_DUE) {
    return false;
  }
  return isOnlinePaymentProvider(booking?.paymentProvider);
}

/**
 * The backend's codes of a refused `POST /payments` (payment-controller):
 * 1 not every booking approved, 2 already paid, 3 the locker is gone.
 */
const PAYMENT_REFUSAL_CODE = Object.freeze({
  NOT_COMMITTED: 1,
  ALREADY_PAID: 2,
  LOCKER_GONE: 3,
});

/**
 * The BFF's refusals of its own: the booking is not the user's, or it is not
 * paid online.
 */
const NOT_PAYABLE_CODES = new Set([
  PAYMENT_REFUSAL_CODE.NOT_COMMITTED,
  "booking_not_found",
  "payment_not_online",
]);

/** The BFF's refusal where the series is other than the page named. */
const SCOPE_CHANGED_CODE = "payment_scope_changed";

/**
 * The i18n key of the message for a payment link that could not be had:
 * already paid (the page is older than the payment), not payable any more,
 * the locker gone, otherwise the general failure.
 * @param {unknown} error The error `startPayment` threw
 * @returns {string}
 */
export function paymentLinkFailureKey(error) {
  const code = backendErrorBodyOf(error)?.code;
  if (code === PAYMENT_REFUSAL_CODE.ALREADY_PAID) {
    return "booking.paymentLink.alreadyPaid";
  }
  if (code === SCOPE_CHANGED_CODE) {
    return "booking.paymentLink.scopeChanged";
  }
  if (code === PAYMENT_REFUSAL_CODE.LOCKER_GONE) {
    return "booking.paymentLink.lockerGone";
  }
  if (NOT_PAYABLE_CODES.has(code)) {
    return "booking.paymentLink.notPayable";
  }
  return "booking.paymentLink.failed";
}

/**
 * Whether a failure says the booking's state is other than the page shows,
 * so the page loads the bookings again rather than offer the same click.
 * @param {string} failureKey What `paymentLinkFailureKey` named
 * @returns {boolean}
 */
export function isStaleStateFailure(failureKey) {
  return (
    failureKey === "booking.paymentLink.alreadyPaid" ||
    failureKey === "booking.paymentLink.notPayable" ||
    failureKey === "booking.paymentLink.scopeChanged"
  );
}
