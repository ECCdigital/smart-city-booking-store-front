import { trimmedString } from "~~/server/utils/cancellationPayload.js";
import { fetchSentCancellationRequest } from "~~/server/utils/cancellationRequest.js";

/**
 * What the page „Stornierung bestätigen“ shows before the click, for whoever
 * holds the link of the second mail (`?hookId=`): the bookings of the
 * cancellation request, whether they can still be cancelled and the refund of
 * now. Changes nothing. `readCancellationConfirmation` reads it.
 *
 * 404 `booking_hook_not_found` for a request that was replaced, confirmed or
 * dropped, or that never was.
 */
export default defineEventHandler(async (event) => {
  const data = await fetchSentCancellationRequest(
    event,
    trimmedString(getQuery(event).hookId),
    "cancellation-refund-preview",
    "Failed to fetch cancellation confirmation",
  );
  return { success: true, data };
});
