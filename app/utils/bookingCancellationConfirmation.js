import {
  CANCELLATION_REQUEST_FAILURE,
  readBlockedReason,
  readRefundPreview,
  resolveCancellationRequestFailure,
} from "~/utils/bookingCancellationRequest.js";
import { backendErrorBodyOf } from "~/utils/checkoutErrors.js";
import { readLinkedBooking } from "~/utils/linkedBooking.js";

/**
 * The confirmation of a cancellation request by the link of the second mail,
 * which cancels. The request itself is `bookingCancellationRequest.js`.
 */

/** The reason the bookings share, `null` where they have none in common. */
function sharedBlockedReasonOf(entries) {
  const reasons = new Set(
    entries.map(({ blockedReason }) => readBlockedReason(blockedReason)),
  );
  return reasons.size === 1 ? [...reasons][0] : null;
}

/**
 * The backend's preview of a cancellation request, read into what the page
 * shows; `null` for an answer that names no booking. `bookings` are those of
 * the request, one for a single booking. `cancellable` and the refund speak
 * of all of them together, so one that is over does not hide the rest.
 *
 * @param {Record<string, unknown> | null} answer
 */
export function readCancellationConfirmation(answer) {
  const entries = Array.isArray(answer?.bookings)
    ? answer.bookings.filter((entry) => readLinkedBooking(entry))
    : [];
  if (entries.length === 0) {
    return null;
  }
  return {
    bookings: entries.map(readLinkedBooking),
    tenantName: typeof answer.tenantName === "string" ? answer.tenantName : "",
    paid: answer.paid === true,
    cancellable: answer.cancellable === true,
    blockedReason: sharedBlockedReasonOf(entries),
    refundPreview: readRefundPreview(answer),
  };
}

/**
 * Whether the confirmation cancelled every booking of the request. The answer
 * names each with its `outcome`; one not cancelled can be confirmed again.
 *
 * @param {{ bookings?: { outcome?: string }[] } | null} answer
 * @returns {boolean}
 */
export function isCancellationDone(answer) {
  const bookings = Array.isArray(answer?.bookings) ? answer.bookings : [];
  return (
    bookings.length > 0 &&
    bookings.every((booking) => booking?.outcome === "cancelled")
  );
}

/**
 * The failure a refused preview or confirmation names, as
 * `resolveCancellationRequestFailure` does; `null` for everything that may be
 * tried again. A request replaced while it was confirmed counts as a link
 * that no longer does.
 *
 * @returns {{ kind: string, reason?: string | null } | null}
 */
export function resolveCancellationConfirmationFailure(error) {
  if (backendErrorBodyOf(error)?.code === "cancellation_request_changed") {
    return { kind: CANCELLATION_REQUEST_FAILURE.INVALID_LINK };
  }
  return resolveCancellationRequestFailure(error);
}
