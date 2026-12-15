import { apiFetch } from "~~/server/api/utils/serverFetch.ts";
import { proxyErrorOf, upstreamErrorOf } from "~~/server/utils/proxyError";

/**
 * Calls the backend's route of the cancellation request,
 * `/api/:tenant/bookings/:id/request-reject`, for the booking the BFF route
 * names. The signed token of the mail's link stands in for the sign-in: no
 * session goes along, since the backend answers 401 to an expired one on
 * public routes too. A refusal is thrown with the backend's status and body.
 *
 * @param {import("h3").H3Event} event
 * @param {{ method: "GET" | "POST", query?: object, body?: object }} options
 * @param {string} failure The route's own message for a refusal
 */
export async function fetchCancellationRequest(event, options, failure) {
  const tenantID = encodeURIComponent(getRouterParam(event, "tenantID"));
  const bookingId = encodeURIComponent(getRouterParam(event, "bookingId"));
  try {
    return await apiFetch(
      `/api/${tenantID}/bookings/${bookingId}/request-reject`,
      options,
    );
  } catch (rejected) {
    throw createError(proxyErrorOf(upstreamErrorOf(rejected), failure));
  }
}
