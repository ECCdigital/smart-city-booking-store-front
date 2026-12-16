import {
  BOOKING_STATUS,
  isFreeBooking,
  resolveBookingStatus,
} from "~/utils/bookingStatus.js";
import { backendErrorBodyOf } from "~/utils/checkoutErrors.js";

/**
 * Whether the booking details offer the payment link:
 * the booking awaits its online payment - approved, priced, not paid, paid
 * over a provider other than the invoice. A requested, cancelled, rejected or
 * withdrawn booking is not `payment_due`, so it offers none. The same rule as
 * the administration's `usesPaymentLink`.
 * @param {import("~/utils/bookingStatus.js").StatusBooking & { paymentProvider?: string }} booking
 * @returns {boolean}
 */
export function offersPaymentLink(booking) {
  if (isFreeBooking(booking)) {
    return false;
  }
  if (resolveBookingStatus(booking) !== BOOKING_STATUS.PAYMENT_DUE) {
    return false;
  }
  const provider = String(booking?.paymentProvider ?? "").trim();
  return provider !== "" && provider.toLowerCase() !== "invoice";
}

/**
 * The backend's codes of a refused `POST /payments` (payment-controller):
 * 1 not every booking approved, 2 already paid.
 */
const PAYMENT_REFUSAL_CODE = Object.freeze({ NOT_COMMITTED: 1, ALREADY_PAID: 2 });

/**
 * The i18n key of the message for a payment link that could not be had:
 * already paid (the page is older than the payment), not approved any more,
 * otherwise the general failure.
 * @param {unknown} error The error `startPayment` threw
 * @returns {string}
 */
export function paymentLinkFailureKey(error) {
  const code = backendErrorBodyOf(error)?.code;
  if (code === PAYMENT_REFUSAL_CODE.ALREADY_PAID) {
    return "booking.paymentLink.alreadyPaid";
  }
  if (code === PAYMENT_REFUSAL_CODE.NOT_COMMITTED) {
    return "booking.paymentLink.notPayable";
  }
  return "booking.paymentLink.failed";
}
