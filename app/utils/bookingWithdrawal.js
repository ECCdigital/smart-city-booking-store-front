import { isLiveBooking } from "~/utils/bookingStatus.js";
import { safeDocumentUrlOf } from "~/utils/safeDocumentUrl.js";

/**
 * The withdrawal of a private customer: a mail to the tenant, which the
 * tenant's staff checks. The backend decides who is offered it - a booking
 * without a company, within 14 days of the booking - and answers the mail
 * as `withdrawalUrl` with each of the customer's bookings, `null` otherwise.
 * A withdrawal changes nothing on the booking by itself.
 */

/**
 * The mail of the withdrawal to open, for a live booking the backend offers
 * it for; `null` otherwise.
 *
 * @param {{ withdrawalUrl?: string | null }} booking
 * @returns {string | null}
 */
export function withdrawalUrlOf(booking) {
  const url = booking?.withdrawalUrl;
  if (!isLiveBooking(booking) || typeof url !== "string") {
    return null;
  }
  return url.startsWith("mailto:") ? url : null;
}

/**
 * The withdrawal as an entry of the BookingCard's menu, under the
 * cancellation: it opens the same mail as the detail page. The detail page's
 * tooltip is no description here but the entry's tooltip, rendered in the
 * slot `withdrawal`. `null` where the backend offers none.
 *
 * @param {{ withdrawalUrl?: string | null }} booking
 * @param {(key: string) => string} t
 * @returns {{ label: string, icon: string, slot: "withdrawal", to: string, external: true } | null}
 */
export function withdrawalMenuItemOf(booking, t) {
  const url = withdrawalUrlOf(booking);
  if (!url) {
    return null;
  }
  return {
    label: t("booking.withdrawal.action"),
    icon: "i-lucide-mail",
    slot: "withdrawal",
    to: url,
    external: true,
  };
}

/**
 * The tenant's right of withdrawal, which the checkout links: the backend's
 * public tenant export carries its absolute address as `rightOfWithdrawalUrl`.
 * `null` without one, or where it is not an http(s) address.
 *
 * @param {{ rightOfWithdrawalUrl?: string | null } | null} tenant
 * @returns {string | null}
 */
export function rightOfWithdrawalUrlOf(tenant) {
  return safeDocumentUrlOf(tenant?.rightOfWithdrawalUrl);
}
