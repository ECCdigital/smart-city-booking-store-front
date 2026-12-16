import { serverFetch } from "~~/server/api/utils/serverFetch.ts";
import { paymentUrlOf } from "~~/shared/utils/httpUrl";
import { proxyErrorOf } from "~~/server/utils/proxyError";

/**
 * The payment link of a booking awaiting its online payment, for the
 * booking details. Asks the backend for a fresh link at every click - a
 * link of the provider can expire - through `POST /api/:tenant/payments`,
 * for this booking alone.
 *
 * The backend refuses with 400 a booking that is not approved yet (code 1)
 * or already paid (code 2), with 409 one whose locker is gone (code 3); the
 * refusal goes through as it came. Answers `{ url }`, or 502
 * `payment_link_missing` where the backend names no address to go to.
 */
export default defineEventHandler(async (event) => {
  const tenantID = getRouterParam(event, "tenantID");
  const bookingId = getRouterParam(event, "bookingId");

  const { data, error } = await serverFetch(
    event,
    `/api/${encodeURIComponent(tenantID)}/payments`,
    { method: "POST", body: { bookingIds: [bookingId], aggregated: false } },
  );

  if (error) {
    throw createError(proxyErrorOf(error, "Failed to start payment"));
  }

  const url = paymentUrlOf(data?.paymentData);
  if (!url) {
    throw createError({
      statusCode: 502,
      statusMessage: "No payment link",
      data: { code: "payment_link_missing" },
    });
  }
  return { url };
});
