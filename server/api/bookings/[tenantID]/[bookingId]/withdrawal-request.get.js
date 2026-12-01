import { serverFetch } from "~~/server/api/utils/serverFetch.ts";
import { proxyErrorOf } from "~~/server/utils/proxyError";

/**
 * The withdrawal form of a booking: what the page
 * shows before the customer sends the withdrawal request. Backend route as
 * this storefront expects it, `GET /api/:tenant/bookings/:id/withdrawal-request`,
 * authorised either by the signed token from the booking mails (`?token=`,
 * for guests) or for the signed-in owner of the booking.
 *
 * Answer: `{ booking: { id, tenantId, title, timeBegin, timeEnd }, tenantName,
 * group: { id, bookingCount, withdrawableCount, paid, paidCount, amountEur } | null,
 * paid, amountEur, withdrawalOffered,
 * openRequest: { timeCreated, refundMethod, ibanMasked } | null }`. The IBAN
 * is only ever masked. A wrong token or someone else's booking: 401, 403 or
 * 404.
 */
export default defineEventHandler(async (event) => {
  const tenantID = getRouterParam(event, "tenantID");
  const bookingId = getRouterParam(event, "bookingId");
  const { token } = getQuery(event);

  const { data, error } = await serverFetch(
    event,
    `/api/${encodeURIComponent(tenantID)}/bookings/${encodeURIComponent(
      bookingId,
    )}/withdrawal-request`,
    {
      method: "GET",
      query:
        typeof token === "string" && token.trim()
          ? { token: token.trim() }
          : undefined,
    },
  );

  if (error) {
    console.error("Error fetching withdrawal form:", error);
    throw createError(proxyErrorOf(error, "Failed to fetch withdrawal form"));
  }
  return data;
});
