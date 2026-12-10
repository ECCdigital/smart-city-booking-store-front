/**
 * Whether the checkout has nothing to pay, so its submit button reads
 * „Verbindlich buchen“ instead of „Zahlungspflichtig buchen“ and the payment
 * choice can be skipped (ECCdigital/tickets#1617).
 *
 * Only a certain 0 EUR is free. While a price check runs or is scheduled
 * (`validating`), the summary still holds the last result, which a changed
 * coupon, discount, amount or period may have overturned.
 *
 * @param {{ items?: unknown[], total?: number, errors?: unknown[] } | null | undefined} summary
 * @param {{ validating?: boolean }} [options]
 */
export function isFreeCheckout(summary, { validating = false } = {}) {
  if (validating || !summary?.items?.length) return false;
  if (summary.errors?.length) return false;
  const total = Number(summary?.total);
  return Number.isFinite(total) && total <= 0.005;
}
