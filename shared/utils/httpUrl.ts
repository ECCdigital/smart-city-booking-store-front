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

/**
 * The payment page that covers exactly the bookings asked for, from what
 * `POST /api/:tenant/payments` answers: a row `{ bookingId, url }` for one
 * booking, a row `{ bookingIds, url }` for an aggregated payment. `null`
 * where no row names them all, so a link for fewer dates is never taken
 * for the whole series.
 */
export function paymentUrlFor(
  paymentData: unknown,
  bookingIds: string[],
): string | null {
  if (!Array.isArray(paymentData) || bookingIds.length === 0) return null;
  const wanted = [...bookingIds].sort().join("\n");
  for (const row of paymentData) {
    const r = row as { bookingId?: unknown; bookingIds?: unknown; url?: unknown } | null;
    const ids = Array.isArray(r?.bookingIds)
      ? r.bookingIds
      : r?.bookingId != null
        ? [r.bookingId]
        : [];
    const url = httpUrlOf(r?.url);
    if (url && [...ids].map(String).sort().join("\n") === wanted) return url;
  }
  return null;
}
