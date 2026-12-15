import {
  refundPercentOf,
  tierDeadline,
  wordTimeBeforeStart,
} from "~/utils/cancellationRefundTiers.js";

/**
 * What a cancellation means in money, read off the backend's preview: for a
 * paid booking what comes back, for an unpaid one the fee that stays to pay.
 * The dialog of the account and the cancellation page say it alike.
 *
 * @typedef {{ originalAmountEur: number, refundAmountEur: number, cancellationFeeEur: number, appliedRefundPercentage?: number | null, suggestedRefundPercentage?: number | null, hoursBeforeStart?: number | null, appliedTierHours?: number | null, timeBeforeStart?: { days: number, hours: number } | null }} RefundPreview
 */

/**
 * Whether the preview names the share that comes back. The sums over several
 * dates have none: it may differ per date.
 */
function namesPercent(preview) {
  return (
    Number.isFinite(preview?.appliedRefundPercentage) ||
    Number.isFinite(preview?.suggestedRefundPercentage)
  );
}

/**
 * The two lines below the booking amount and which case it is:
 * - `free`: the booking costs nothing, there is no amount to show.
 * - `feeDue`: unpaid, and the tiers leave a fee to pay.
 * - `line`: paid, what is retained; unpaid, what drops of the amount due.
 *   `percent` is null where the preview names none.
 * - `total`: the refund, or the fee still to pay.
 *
 * @param {RefundPreview | null} preview
 * @param {{ paid: boolean }} options
 */
export function refundFiguresOf(preview, { paid }) {
  const refundPercent = namesPercent(preview) ? refundPercentOf(preview) : null;
  const feePercent = refundPercent === null ? null : 100 - refundPercent;
  const refundEur = preview?.refundAmountEur;
  const feeEur = preview?.cancellationFeeEur;
  return {
    free: preview?.originalAmountEur === 0,
    feeDue: !paid && Number(feeEur) > 0,
    line: paid
      ? {
          labelKey: "booking.cancellation.fee",
          percent: feePercent,
          amountEur: feeEur,
        }
      : {
          labelKey: "booking.cancellation.dropped",
          percent: refundPercent,
          amountEur: refundEur,
        },
    total: paid
      ? { labelKey: "booking.cancellation.refund", amountEur: refundEur }
      : { labelKey: "booking.cancellation.dueNow", amountEur: feeEur },
  };
}

/**
 * The tier the refund applied as it is named everywhere, such as „bis 36
 * Stunden vor Beginn“ or „bis 2 Tage vor Beginn“; below the lowest deadline,
 * where that tier still applies, „unter 2 Tagen vor Beginn“ or „nach Beginn“,
 * as the backend words it in mail and receipt. `null` without a scale, where
 * no tier applies.
 */
function appliedTierOf({ appliedTierHours, hoursBeforeStart }, t) {
  if (!Number.isFinite(appliedTierHours)) return null;
  const below =
    Number.isFinite(hoursBeforeStart) && hoursBeforeStart < appliedTierHours;
  if (appliedTierHours === 0) {
    return t(`booking.cancellation.${below ? "tierAfterStart" : "tierAtStart"}`);
  }
  const { amount, unit } = tierDeadline(appliedTierHours);
  const key = `tier${below ? "Below" : ""}${unit === "days" ? "Days" : "Hours"}`;
  return t(`booking.cancellation.${key}`, { n: amount }, amount);
}

/** The sentences for several dates: the amounts, as the share may differ. */
function severalHintsOf(preview, { paid, tenant }, { t, formatPrice }) {
  if (paid) {
    return {
      tier: t("booking.cancellation.several.refundHint", { tenant }),
      unpaid: "",
    };
  }
  const key = refundFiguresOf(preview, { paid }).feeDue ? "feeDue" : "noFee";
  return {
    tier: "",
    unpaid: t(`booking.cancellation.several.${key}`, {
      dropped: formatPrice(preview.refundAmountEur),
      fee: formatPrice(preview.cancellationFeeEur),
    }),
  };
}

/**
 * The sentences beside the figures:
 * - `tier`: the tier that applies and, for a paid booking, the shares.
 * - `unpaid`: the share that drops by the time left, and what stays to pay;
 *   for an unpaid booking only.
 * Each is empty where there is nothing to say.
 *
 * @param {RefundPreview | null} preview
 * @param {{ paid: boolean, tenant: string, several?: boolean }} options
 *   `several`: the preview sums up several dates of a series
 * @param {{ t: Function, formatPrice: (amount: number) => string }} texts
 * @returns {{ tier: string, unpaid: string }}
 */
export function refundHintsOf(preview, options, texts) {
  const { paid, tenant, several = false } = options;
  const { t, formatPrice } = texts;
  if (!preview) {
    return { tier: "", unpaid: "" };
  }
  if (several) {
    return severalHintsOf(preview, options, texts);
  }
  if (paid && !namesPercent(preview)) {
    return { tier: "", unpaid: "" };
  }
  const percent = refundPercentOf(preview);
  const tier = appliedTierOf(preview, t);

  if (paid) {
    const key = tier ? "tierHint" : "refundHint";
    return {
      tier: t(`booking.cancellation.${key}`, {
        tier,
        tenant,
        percent,
        feePercent: 100 - percent,
      }),
      unpaid: "",
    };
  }

  const time = wordTimeBeforeStart(preview.timeBeforeStart, t);
  const key = refundFiguresOf(preview, { paid }).feeDue
    ? "booking.cancellation.unpaidFeeDue"
    : "booking.cancellation.unpaidBooking";
  return {
    tier: tier ? t("booking.cancellation.tierHintUnpaid", { tier }) : "",
    unpaid: t(time ? key : `${key}NoTime`, {
      time,
      percent,
      fee: formatPrice(preview.cancellationFeeEur),
    }),
  };
}
