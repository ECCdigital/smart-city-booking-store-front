import {
  BLOCKED_REASON,
  CANCELLATION_REQUEST_FAILURE,
  CANCELLATION_SCOPE,
  readBlockedReason,
  readContactHint,
  readRefundPreview,
  resolveCancellationRequestFailure,
} from "~/utils/bookingCancellationRequest.js";
import { backendErrorBodyOf } from "~/utils/checkoutErrors.js";
import { readLinkedBooking, sortedByTime } from "~/utils/linkedBooking.js";

/**
 * The confirmation of a cancellation request by the link of the second mail,
 * which cancels: of one booking, or of the dates of a series it was sent for.
 * The request itself is `bookingCancellationRequest.js`.
 */

/** Why a date of a series is left out, besides `BLOCKED_REASON`. */
const SERIES_REASONS = Object.freeze([
  // A newer request for this date alone waits for its own confirmation.
  "replaced",
  // Cancelled and taken back by the administration since the request.
  "dropped",
]);

/** The reason at one booking; `unknown` for one this storefront does not know. */
function readReason(reason) {
  if (reason === null || reason === undefined) return null;
  return (
    readBlockedReason(reason) ??
    (SERIES_REASONS.includes(reason) ? reason : "unknown")
  );
}

/** The bookings an answer names, by time, with the fields `read` adds. */
function readBookings(answer, read) {
  const entries = Array.isArray(answer?.bookings) ? answer.bookings : [];
  return sortedByTime(
    entries.flatMap((entry) => {
      const booking = readLinkedBooking(entry);
      return booking
        ? [
            {
              ...booking,
              blockedReason: readReason(entry.blockedReason),
              ...read(entry),
            },
          ]
        : [];
    }),
  );
}

/** The reason the bookings share, `null` where they have none in common. */
function sharedBlockedReasonOf(bookings) {
  const reasons = new Set(
    bookings.map(({ blockedReason }) => readBlockedReason(blockedReason)),
  );
  return reasons.size === 1 ? [...reasons][0] : null;
}

/**
 * The refund to show: one entry, or two where paid and unpaid dates are left
 * together. `several` says that its preview sums up dates; that of one date
 * names its percentage and tier as well.
 */
function refundsOf(answer, entriesLeft) {
  const partOf = (paid, sums, entries) => {
    const preview = readRefundPreview(sums);
    if (!preview) return [];
    const several = entries.length > 1;
    const own = several ? null : readRefundPreview(entries[0]?.refundPreview);
    return [{ paid, several, preview: own ?? preview }];
  };
  if (answer.paid !== true) {
    return partOf(false, answer, entriesLeft);
  }
  return [
    ...partOf(
      true,
      answer,
      entriesLeft.filter((entry) => entry.paid === true),
    ),
    ...partOf(
      false,
      answer.unpaidRefundPreview,
      entriesLeft.filter((entry) => entry.paid !== true),
    ),
  ];
}

/**
 * The ids of the bookings whose cancellation brings a receipt. The dates of
 * one state are cancelled together: without a price there is none, nor for
 * several dates still requested.
 */
function receiptIdsOf(entriesLeft) {
  const requested = entriesLeft.filter(({ status }) => status === "requested");
  return entriesLeft
    .filter(
      (entry) =>
        entry.refundPreview?.originalAmountEur > 0 &&
        !(entry.status === "requested" && requested.length > 1),
    )
    .map(({ id }) => id);
}

/**
 * The backend's preview of a cancellation request, read into what the page
 * shows; `null` for an answer that names no booking. `bookings` are those of
 * the request, one for a single booking, each `cancellable` or with the
 * reason it is left out and, where the policy is it, the tenant's hint whom
 * to ask instead. `cancellable` at the top speaks of all of them
 * together, so one that is over does not hide the rest. `receiptIds` are the
 * bookings whose cancellation brings a receipt.
 *
 * @param {Record<string, unknown> | null} answer
 */
export function readCancellationConfirmation(answer) {
  const bookings = readBookings(answer, (entry) => ({
    cancellable: entry.cancellable === true,
    contactHint: readContactHint(entry),
  }));
  if (bookings.length === 0) {
    return null;
  }
  const entriesLeft = answer.bookings.filter(
    (entry) => entry?.cancellable === true,
  );
  return {
    bookings,
    tenantName: typeof answer.tenantName === "string" ? answer.tenantName : "",
    cancellable: answer.cancellable === true,
    blockedReason: sharedBlockedReasonOf(bookings),
    refunds: refundsOf(answer, entriesLeft),
    receiptIds: receiptIdsOf(entriesLeft),
  };
}

/**
 * What the confirmation did with each booking of the request; `null` for an
 * answer that names none. `cancelled` are those of this click;
 * `alreadyCancelled` were so before it, as by the first of two tries;
 * `unconfirmed` is for `settledOutcomeOf` to fill.
 *
 * @param {{ bookings?: { outcome?: string, blockedReason?: string | null }[] } | null} answer
 * @returns {{ cancelled: object[], alreadyCancelled: object[], failed: object[], unconfirmed: object[], leftOut: object[] } | null}
 */
export function readConfirmationOutcome(answer) {
  const outcome = {
    cancelled: [],
    alreadyCancelled: [],
    failed: [],
    unconfirmed: [],
    leftOut: [],
  };
  const bookings = readBookings(answer, ({ outcome }) => ({ outcome }));
  for (const { outcome: name, ...booking } of bookings) {
    if (name === "cancelled") {
      outcome.cancelled.push(booking);
    } else if (name !== "left_out") {
      outcome.failed.push(booking);
    } else if (booking.blockedReason === BLOCKED_REASON.CANCELLED) {
      outcome.alreadyCancelled.push(booking);
    } else {
      outcome.leftOut.push(booking);
    }
  }
  return bookings.length > 0 ? outcome : null;
}

/**
 * The outcome where the request no longer counts by the time the page reads
 * it again: the failed ones cannot be confirmed here any more. Whether a
 * second click cancelled them or the request was replaced or dropped, the
 * backend does not say, so neither does the page.
 */
export function settledOutcomeOf({ failed, ...outcome }) {
  return { ...outcome, unconfirmed: failed, failed: [] };
}

/**
 * Whether the confirmation cancelled all it could. A date left out does not
 * stand in the way, a failed one can be confirmed again.
 *
 * @param {ReturnType<typeof readConfirmationOutcome>} outcome
 * @returns {boolean}
 */
export function isCancellationDone(outcome) {
  return (
    outcome !== null &&
    outcome.cancelled.length > 0 &&
    outcome.failed.length === 0
  );
}

/**
 * The dates of a series by what came of them, as `CancellationSeriesCard`
 * lists them, without the empty groups. Below a heading that says
 * „Storniert“ there is no reason to name.
 *
 * @param {NonNullable<ReturnType<typeof readConfirmationOutcome>>} outcome
 */
export function outcomeGroupsOf({
  cancelled,
  alreadyCancelled,
  failed,
  unconfirmed,
  leftOut,
}) {
  const unreasoned = (booking) => ({ ...booking, blockedReason: null });
  return [
    { name: "cancelled", dates: cancelled.map(unreasoned) },
    { name: "alreadyCancelled", dates: alreadyCancelled.map(unreasoned) },
    {
      name: "unconfirmed",
      dates: unconfirmed.map((booking) => ({
        ...booking,
        reason: "unconfirmed",
      })),
    },
    {
      name: "notCancelled",
      dates: [
        ...failed.map((booking) => ({ ...booking, reason: "failed" })),
        ...leftOut,
      ],
    },
  ].filter(({ dates }) => dates.length > 0);
}

/**
 * The failure a refused preview or confirmation names, as
 * `resolveCancellationRequestFailure` does; `null` for everything that may be
 * tried again. A request replaced while it was confirmed counts as a link
 * that no longer does. With `several` dates it may still count for the
 * others, as may one whose dates changed: `seriesChanged`.
 *
 * @param {unknown} error
 * @param {{ several?: boolean }} [request]
 * @returns {{ kind: string, reason?: string | null } | null}
 */
export function resolveCancellationConfirmationFailure(
  error,
  { several = false } = {},
) {
  const code = backendErrorBodyOf(error)?.code;
  if (code === "no_date_cancellable") {
    return { kind: CANCELLATION_REQUEST_FAILURE.BLOCKED, reason: null };
  }
  if (several) {
    return resolveCancellationRequestFailure(error, {
      scope: CANCELLATION_SCOPE.SERIES,
    });
  }
  if (code === "cancellation_request_changed") {
    return { kind: CANCELLATION_REQUEST_FAILURE.INVALID_LINK };
  }
  return resolveCancellationRequestFailure(error);
}
