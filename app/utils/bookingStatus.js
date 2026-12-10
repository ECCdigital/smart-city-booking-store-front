/**
 * The booking state as the backend (4.3) stores it in `booking.status`: the
 * one value that says where a booking stands in its life.
 * Do not rename without coordinating with the backend.
 */
export const BOOKING_STATUS = Object.freeze({
  REQUESTED: "requested",
  PAYMENT_DUE: "payment_due",
  CONFIRMED: "confirmed",
  REJECTED: "rejected",
  CANCELLED: "cancelled",
  WITHDRAWN: "withdrawn",
});

const BOOKING_STATUSES = Object.values(BOOKING_STATUS);

/**
 * Stable i18n keys for resolved booking status (frontend).
 * Do not rename without coordinating with the backend.
 */
export const BOOKING_STATUS_I18N = {
  AWAITING_APPROVAL: "status.awaiting_approval",
  PAYMENT_EXPECTED: "status.payment_expected",
  PAID_COMPLETED: "status.paid_completed",
  REJECTED: "status.rejected",
  WITHDRAWN: "status.withdrawn",
  CONFIRMED_WITHOUT_PAYMENT: "status.confirmed_without_payment",
};

/**
 * API-level error reason codes (i18n-friendly), used when success: false.
 */
export const BOOKING_STATUS_REASONS = {
  MISSING_PARAMETERS: "booking_status.missing_parameters",
  INTERNAL_ERROR: "booking_status.internal_error",
  BOOKING_NOT_FOUND: "booking_status.booking_not_found",
};

/**
 * The slice of a booking the status facade reads: `status` first, the
 * derived flags only where a payload carries no status, the price and the
 * refund record for the payment question.
 * @typedef {{ status?: string, isCommitted?: boolean, isPayed?: boolean, isRejected?: boolean, priceEur?: number | string | null, cancellationRefund?: { cancelledFrom?: string, origin?: string } }} StatusBooking
 */

/**
 * A booking that costs nothing. A missing or blank price is not free: the
 * price is unknown, not zero.
 * @param {{ priceEur?: number | string | null }} booking
 * @returns {boolean}
 */
export function isFreeBooking(booking) {
  const rawPriceEur = booking?.priceEur;
  if (
    rawPriceEur === null ||
    rawPriceEur === undefined ||
    (typeof rawPriceEur === "string" && rawPriceEur.trim() === "")
  ) {
    return false;
  }

  const priceEur = Number(rawPriceEur);
  return Number.isFinite(priceEur) && priceEur <= 0;
}

/**
 * The one price question, asked the other way round, so a booking with an
 * unknown price counts as priced everywhere.
 * @param {{ priceEur?: number | string | null }} booking
 * @returns {boolean}
 */
function isPriced(booking) {
  return !isFreeBooking(booking);
}

/**
 * The state the three derived flags stand for - a port of the backend's
 * `statusFromFlags` (booking-state.js), so both sides read a flag-only
 * payload the same way. The impossible combination "paid but never
 * committed" of a priced booking reads as confirmed: the payment is the
 * stronger statement.
 * @param {StatusBooking} booking
 * @returns {string} One of BOOKING_STATUS
 */
function statusFromFlags(booking) {
  const isCommitted = Boolean(booking?.isCommitted);
  const isPayed = Boolean(booking?.isPayed);
  const isRejected = Boolean(booking?.isRejected);
  const priced = isPriced(booking);

  if (isRejected) {
    return isCommitted ? BOOKING_STATUS.CANCELLED : BOOKING_STATUS.REJECTED;
  }
  if (isPayed && !isCommitted && priced) {
    return BOOKING_STATUS.CONFIRMED;
  }
  if (!isCommitted) {
    return BOOKING_STATUS.REQUESTED;
  }
  if (priced && !isPayed) {
    return BOOKING_STATUS.PAYMENT_DUE;
  }
  return BOOKING_STATUS.CONFIRMED;
}

/**
 * The booking state, read off `booking.status`. A payload that carries no
 * status (the v2 booking-status answer) or one this storefront does not know
 * is read off its flags instead.
 * @param {StatusBooking} booking
 * @returns {string} One of BOOKING_STATUS
 */
export function resolveBookingStatus(booking) {
  const status = booking?.status;
  return BOOKING_STATUSES.includes(status) ? status : statusFromFlags(booking);
}

/**
 * A living booking: neither rejected, cancelled nor withdrawn.
 * @param {StatusBooking} booking
 * @returns {boolean}
 */
export function isLiveBooking(booking) {
  const status = resolveBookingStatus(booking);
  return (
    status === BOOKING_STATUS.REQUESTED ||
    status === BOOKING_STATUS.PAYMENT_DUE ||
    status === BOOKING_STATUS.CONFIRMED
  );
}

/**
 * A living booking the provider has approved - with or without a payment
 * still outstanding. A cancelled booking keeps `isCommitted: true` in its
 * flags, so this is not the flag.
 * @param {StatusBooking} booking
 * @returns {boolean}
 */
export function isCommittedBooking(booking) {
  const status = resolveBookingStatus(booking);
  return (
    status === BOOKING_STATUS.PAYMENT_DUE || status === BOOKING_STATUS.CONFIRMED
  );
}

/**
 * Nothing left to pay: the booking is free, paid, or was cancelled or
 * withdrawn out of the paid state. Only those need more than `status` to
 * tell - `cancellationRefund.cancelledFrom`, or the paid flag where a
 * payload has no refund record.
 * @param {StatusBooking} booking
 * @returns {boolean}
 */
export function isSettledBooking(booking) {
  if (!isPriced(booking)) {
    return true;
  }
  switch (resolveBookingStatus(booking)) {
    case BOOKING_STATUS.CONFIRMED:
      return true;
    case BOOKING_STATUS.CANCELLED:
    case BOOKING_STATUS.WITHDRAWN: {
      const cancelledFrom = booking?.cancellationRefund?.cancelledFrom;
      return cancelledFrom
        ? cancelledFrom === BOOKING_STATUS.CONFIRMED
        : booking?.isPayed === true;
    }
    default:
      return false;
  }
}

/**
 * Maps a booking entity to a frontend i18n status key, read off
 * `booking.status` - the same table as the backend's `resolveBookingStatusKey`
 * (booking-status-keys.js).
 * @param {StatusBooking} booking
 * @returns {string}
 */
export function resolveBookingStatusKey(booking) {
  switch (resolveBookingStatus(booking)) {
    case BOOKING_STATUS.REJECTED:
    case BOOKING_STATUS.CANCELLED:
      return BOOKING_STATUS_I18N.REJECTED;
    case BOOKING_STATUS.WITHDRAWN:
      return BOOKING_STATUS_I18N.WITHDRAWN;
    case BOOKING_STATUS.REQUESTED:
      return BOOKING_STATUS_I18N.AWAITING_APPROVAL;
    case BOOKING_STATUS.PAYMENT_DUE:
      return BOOKING_STATUS_I18N.PAYMENT_EXPECTED;
    default:
      return isPriced(booking)
        ? BOOKING_STATUS_I18N.PAID_COMPLETED
        : BOOKING_STATUS_I18N.CONFIRMED_WITHOUT_PAYMENT;
  }
}

/**
 * @param {Record<string, unknown>} booking
 * @returns {string}
 */
export function effectiveBookingStatusI18nKey(booking) {
  const key = booking?.statusKey;
  if (typeof key === "string" && key.startsWith("status.")) {
    return key;
  }
  return resolveBookingStatusKey(booking);
}

/**
 * The state as the account names it. A request the customer withdrew
 * themselves stays `rejected` in the backend, but the audit
 * `cancellationRefund.origin: "user"` says who did it, and the customer reads
 * it as cancelled. A booking rejected before that audit existed has no
 * `cancellationRefund` and stays rejected.
 * @param {StatusBooking} booking
 * @returns {string} One of BOOKING_STATUS
 */
function resolveDisplayStatus(booking) {
  const status = resolveBookingStatus(booking);
  return status === BOOKING_STATUS.REJECTED &&
    booking?.cancellationRefund?.origin === "user"
    ? BOOKING_STATUS.CANCELLED
    : status;
}

/**
 * The i18n key of the heading above `rejectionReason`, which the backend
 * writes for both a rejection and a cancellation.
 * @param {StatusBooking} booking
 * @returns {string}
 */
export function resolveBookingReasonHeadingKey(booking) {
  return resolveDisplayStatus(booking) === BOOKING_STATUS.REJECTED
    ? "account.bookingDetails.rejectionReason"
    : "account.bookingDetails.cancellationReason";
}

/**
 * How the account shows each state. `payment_due` reads as confirmed: the
 * payment chip next to it says what is still outstanding.
 */
const STATUS_PRESENTATION = {
  [BOOKING_STATUS.REQUESTED]: {
    labelKey: "booking.status.requested",
    color: "bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-200",
    icon: "i-lucide-hourglass",
    tooltipKey: "booking.status.requestedTooltip",
  },
  [BOOKING_STATUS.PAYMENT_DUE]: {
    labelKey: "booking.status.payment_due",
    color: "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200",
    icon: "i-lucide-check",
    tooltipKey: null,
  },
  [BOOKING_STATUS.CONFIRMED]: {
    labelKey: "booking.status.confirmed",
    color: "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200",
    icon: "i-lucide-check",
    tooltipKey: null,
  },
  [BOOKING_STATUS.REJECTED]: {
    labelKey: "booking.status.rejected",
    color: "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200",
    icon: "i-lucide-x",
    tooltipKey: null,
  },
  [BOOKING_STATUS.CANCELLED]: {
    labelKey: "booking.status.cancelled",
    color: "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200",
    icon: "i-lucide-x",
    tooltipKey: null,
  },
  // The tenant accepted the customer's withdrawal.
  [BOOKING_STATUS.WITHDRAWN]: {
    labelKey: "booking.status.withdrawn",
    color: "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200",
    icon: "i-lucide-undo-2",
    tooltipKey: "booking.status.withdrawnTooltip",
  },
};

/**
 * @param {StatusBooking} booking
 * @param {(key: string) => string} t
 * @returns {{ status: string, label: string, color: string, icon: string, tooltip: string | null }}
 */
export function resolveBookingStatusChip(booking, t) {
  const status = resolveBookingStatus(booking);
  const presentation = STATUS_PRESENTATION[resolveDisplayStatus(booking)];

  return {
    status,
    label: t(presentation.labelKey),
    color: presentation.color,
    icon: presentation.icon,
    tooltip: presentation.tooltipKey ? t(presentation.tooltipKey) : null,
  };
}

/**
 * @param {StatusBooking} booking
 * @param {(key: string) => string} t
 * @returns {string}
 */
export function resolveBookingStatusSearchLabel(booking, t) {
  const status = resolveDisplayStatus(booking);
  return t(STATUS_PRESENTATION[status].labelKey).toLowerCase();
}
