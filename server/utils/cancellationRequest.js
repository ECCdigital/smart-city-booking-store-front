import { apiFetch } from "~~/server/api/utils/serverFetch.ts";
import { proxyErrorOf, upstreamErrorOf } from "~~/server/utils/proxyError";

/**
 * Calls a backend route below the booking the BFF route names, for whoever
 * holds a link of its mails. The key in that link stands in for the sign-in:
 * no session goes along, since the backend answers 401 to an expired one on
 * public routes too. A refusal is thrown with the backend's status and body.
 *
 * @param {import("h3").H3Event} event
 * @param {string} path Below `/api/:tenant/bookings/:id/`, encoded
 * @param {{ method: "GET" | "POST", query?: object, body?: object, retry?: false }} options
 * @param {string} failure The route's own message for a refusal
 */
async function fetchWithoutSession(event, path, options, failure) {
  const tenantID = encodeURIComponent(getRouterParam(event, "tenantID"));
  const bookingId = encodeURIComponent(getRouterParam(event, "bookingId"));
  try {
    return await apiFetch(
      `/api/${tenantID}/bookings/${bookingId}/${path}`,
      options,
    );
  } catch (rejected) {
    throw createError(proxyErrorOf(upstreamErrorOf(rejected), failure));
  }
}

/**
 * The route of the cancellation request, `request-reject`, with the signed
 * token of the mail's link.
 *
 * @param {import("h3").H3Event} event
 * @param {{ method: "GET" | "POST", query?: object, body?: object }} options
 * @param {string} failure The route's own message for a refusal
 */
export function fetchCancellationRequest(event, options, failure) {
  return fetchWithoutSession(event, "request-reject", options, failure);
}

/**
 * The routes of a cancellation request already sent, `hooks/:hookId/…`, with
 * the id the link of the second mail carries. A link without one is refused
 * like one that no longer counts: 404 `booking_hook_not_found`.
 *
 * Both are a GET at the backend, though `release` cancels. ofetch repeats a
 * failed GET by itself; a cancellation is only sent again on a new click.
 *
 * @param {import("h3").H3Event} event
 * @param {string} hookId
 * @param {"cancellation-refund-preview" | "release"} action
 * @param {string} failure The route's own message for a refusal
 */
export async function fetchSentCancellationRequest(
  event,
  hookId,
  action,
  failure,
) {
  if (!hookId) {
    throw createError({
      statusCode: 404,
      statusMessage: failure,
      data: { code: "booking_hook_not_found" },
    });
  }
  return fetchWithoutSession(
    event,
    `hooks/${encodeURIComponent(hookId)}/${action}`,
    { method: "GET", retry: action === "release" ? false : undefined },
    failure,
  );
}
