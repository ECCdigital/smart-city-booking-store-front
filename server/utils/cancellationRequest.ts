import type { H3Event } from "h3";
import { apiFetch } from "~~/server/api/utils/serverFetch";
import { proxyErrorOf, upstreamErrorOf } from "~~/server/utils/proxyError";
import { throwIfRateLimited } from "~~/server/utils/rateLimit";

type FetchOptions = NonNullable<Parameters<typeof apiFetch>[1]>;

/**
 * Calls a backend route below the booking the BFF route names, for whoever
 * holds a link of its mails. The key in that link stands in for the sign-in:
 * no session goes along, since the backend answers 401 to an expired one on
 * public routes too. A refusal is thrown with the backend's status and body,
 * a 429 with its `Retry-After`.
 *
 * @param path - Below `/api/:tenant/bookings/:id/`, encoded.
 * @param failure - The route's own message for a refusal.
 */
export async function fetchWithoutSession(
  event: H3Event,
  path: string,
  options: FetchOptions,
  failure: string,
): Promise<unknown> {
  const tenantID = encodeURIComponent(getRouterParam(event, "tenantID") ?? "");
  const bookingId = encodeURIComponent(
    getRouterParam(event, "bookingId") ?? "",
  );
  try {
    return await apiFetch(
      `/api/${tenantID}/bookings/${bookingId}/${path}`,
      options,
    );
  } catch (rejected) {
    throwIfRateLimited(event, rejected);
    throw createError(proxyErrorOf(upstreamErrorOf(rejected), failure));
  }
}

/**
 * The route of the cancellation request, `request-reject`, with the signed
 * token of the mail's link.
 *
 * @param failure - The route's own message for a refusal.
 */
export function fetchCancellationRequest(
  event: H3Event,
  options: FetchOptions,
  failure: string,
): Promise<unknown> {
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
 * @param failure - The route's own message for a refusal.
 */
export async function fetchSentCancellationRequest(
  event: H3Event,
  hookId: string,
  action: "cancellation-refund-preview" | "release",
  failure: string,
): Promise<unknown> {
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
