import { apiFetch } from "~~/server/api/utils/serverFetch.ts";
import { proxyErrorOf, upstreamErrorOf } from "~~/server/utils/proxyError";
import { clientIpHeaders, throwIfRateLimited } from "~~/server/utils/rateLimit";

/**
 * Asks the backend to mail a new cancellation link to the address of the
 * booking, for whoever has an old or broken one. No session goes along, since
 * the backend answers 401 to an expired one on public routes too.
 *
 * Always 202, whether there is such a booking or not; only the backend's limit
 * per IP answers 429 with `Retry-After`, which is handed on.
 */
export default defineEventHandler(async (event) => {
  const tenantID = encodeURIComponent(getRouterParam(event, "tenantID"));
  const bookingId = encodeURIComponent(getRouterParam(event, "bookingId"));
  try {
    await apiFetch(`/api/${tenantID}/bookings/${bookingId}/cancellation-link`, {
      method: "POST",
      headers: clientIpHeaders(event),
    });
  } catch (rejected) {
    throwIfRateLimited(event, rejected);
    throw createError(
      proxyErrorOf(
        upstreamErrorOf(rejected),
        "Failed to request a cancellation link",
      ),
    );
  }
  setResponseStatus(event, 202);
  return { success: true };
});
