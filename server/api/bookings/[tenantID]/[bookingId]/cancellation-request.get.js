import { trimmedString } from "~~/server/utils/cancellationPayload.js";
import { fetchCancellationRequest } from "~~/server/utils/cancellationRequest.js";

/**
 * What the cancellation page shows before the request is sent, for whoever
 * holds the link of a booking mail (`?token=`): the booking, whether it can be
 * cancelled and if not why, the refund and whether a request is open already.
 * `readCancellationView` reads it.
 *
 * 404 `booking_not_found` for a link without a token, with a wrong one or for
 * no booking.
 */
export default defineEventHandler(async (event) => {
  const token = trimmedString(getQuery(event).token);

  const data = await fetchCancellationRequest(
    event,
    { method: "GET", query: token ? { token } : undefined },
    "Failed to fetch cancellation view",
  );
  return { success: true, data };
});
