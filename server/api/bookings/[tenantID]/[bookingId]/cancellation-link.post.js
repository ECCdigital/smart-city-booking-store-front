import { fetchWithoutSession } from "~~/server/utils/cancellationRequest";
import { clientIpHeaders } from "~~/server/utils/rateLimit";

/**
 * Asks the backend to mail a new cancellation link to the address of the
 * booking, for whoever has an old or broken one.
 *
 * Always 202, whether there is such a booking or not; only the backend's limit
 * per IP answers 429 with `Retry-After`, which is handed on.
 */
export default defineEventHandler(async (event) => {
  await fetchWithoutSession(
    event,
    "cancellation-link",
    { method: "POST", headers: clientIpHeaders(event) },
    "Failed to request a cancellation link",
  );
  setResponseStatus(event, 202);
  return { success: true };
});
