import { serverFetch } from "~~/server/api/utils/serverFetch.ts";
import { paymentUrlFor } from "~~/shared/utils/httpUrl";
import { isOnlinePaymentProvider } from "~~/shared/utils/paymentProvider";
import { proxyErrorOf } from "~~/server/utils/proxyError";

/**
 * A booking that still awaits its payment: approved, not paid, not
 * cancelled, rejected or withdrawn.
 */
function awaitsPayment(booking) {
  return booking?.status === "payment_due" && !booking.isPayed;
}

/**
 * The bookings one click pays: the booking alone, or for a date of a series
 * every date of the series that still awaits its payment, together - as the
 * checkout and the administration pay a series. Only the user's own
 * bookings count. The page named a series (`seriesId`) or none; where the
 * backend knows another, the click would pay other than the page said, so
 * it is refused with 409 `payment_scope_changed`.
 */
async function bookingIdsToPay(event, tenantID, booking, ownBookings, seriesId) {
  const { data, error } = await serverFetch(
    event,
    `/api/${encodeURIComponent(tenantID)}/group-bookings`,
    { method: "GET" },
  );
  if (error) {
    throw createError(proxyErrorOf(error, "Failed to fetch series"));
  }

  const series = Array.isArray(data)
    ? data.find((group) => group?.bookingIds?.includes(booking.id))
    : null;
  if ((series ? String(series.id) : null) !== seriesId) {
    throw createError({
      statusCode: 409,
      statusMessage: "Series changed",
      data: { code: "payment_scope_changed" },
    });
  }
  if (!series) {
    return [booking.id];
  }

  const open = new Set(ownBookings.filter(awaitsPayment).map((b) => b.id));
  return series.bookingIds.filter((id) => id === booking.id || open.has(id));
}

/**
 * The payment link of a booking awaiting its online payment, for the
 * booking details. Asks the backend for a fresh link at every click - a
 * link of the provider can expire - through `POST /api/:tenant/payments`,
 * for a date of a series one for its open dates together (`aggregated`).
 * The body names the series the page showed: `{ seriesId }`, null for none.
 *
 * The backend's payment route is public, so this route answers only the
 * signed-in user's own bookings (`/api/bookings/assigned`): 401 without a
 * sign-in, 404 `booking_not_found` for anyone else's booking, 409
 * `payment_not_online` for one not paid over pmPayment, GiroCockpit or
 * ePayBL.
 *
 * The backend refuses with 400 a booking that is not approved yet (code 1)
 * or already paid (code 2), with 409 one whose locker is gone (code 3); the
 * refusal goes through as it came. Answers `{ success, data: { url } }`, or
 * 502 `payment_link_missing` where the backend names no address for exactly
 * the bookings asked for.
 */
export default defineEventHandler(async (event) => {
  const tenantID = getRouterParam(event, "tenantID");
  const bookingId = getRouterParam(event, "bookingId");
  const body = await readBody(event).catch(() => null);
  const seriesId =
    body?.seriesId == null || body.seriesId === "" ? null : String(body.seriesId);

  const assigned = await serverFetch(event, "/api/bookings/assigned", {
    method: "GET",
  });
  if (assigned.error) {
    throw createError(proxyErrorOf(assigned.error, "Failed to fetch bookings"));
  }

  const ownBookings = (Array.isArray(assigned.data) ? assigned.data : []).filter(
    (b) => b?.tenantId === tenantID,
  );
  const booking = ownBookings.find((b) => b.id === bookingId);
  if (!booking) {
    throw createError({
      statusCode: 404,
      statusMessage: "Booking not found",
      data: { code: "booking_not_found" },
    });
  }
  if (!isOnlinePaymentProvider(booking.paymentProvider)) {
    throw createError({
      statusCode: 409,
      statusMessage: "Booking is not paid online",
      data: { code: "payment_not_online" },
    });
  }

  const bookingIds = await bookingIdsToPay(
    event,
    tenantID,
    booking,
    ownBookings,
    seriesId,
  );

  const { data, error } = await serverFetch(
    event,
    `/api/${encodeURIComponent(tenantID)}/payments`,
    {
      method: "POST",
      body: { bookingIds, aggregated: bookingIds.length > 1 },
    },
  );

  if (error) {
    throw createError(proxyErrorOf(error, "Failed to start payment"));
  }

  const url = paymentUrlFor(data?.paymentData, bookingIds);
  if (!url) {
    throw createError({
      statusCode: 502,
      statusMessage: "No payment link",
      data: { code: "payment_link_missing" },
    });
  }
  return { success: true, data: { url } };
});
