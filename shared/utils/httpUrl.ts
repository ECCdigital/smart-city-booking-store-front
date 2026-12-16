/**
 * An address that may go into an `href` or `location`: an absolute http(s)
 * URL, trimmed; anything else none.
 */
export function httpUrlOf(value: unknown): string | null {
  const trimmed = typeof value === "string" ? value.trim() : "";
  if (!trimmed) return null;
  try {
    const { protocol } = new URL(trimmed);
    return protocol === "http:" || protocol === "https:" ? trimmed : null;
  } catch {
    return null;
  }
}

/**
 * The payment page from what the backend's `createPayment` answers - in the
 * checkout's `payment.data` and in `paymentData` of `POST /api/:tenant/payments`.
 * Every online provider (pmPayment, GiroCockpit, ePayBL) answers rows
 * `[{ bookingId | bookingIds, url }]`; the first http(s) address counts.
 * `null` where there is none, as for the invoice.
 */
export function paymentUrlOf(paymentData: unknown): string | null {
  if (!Array.isArray(paymentData)) return null;
  for (const row of paymentData) {
    const url = httpUrlOf((row as { url?: unknown } | null)?.url);
    if (url) return url;
  }
  return null;
}
