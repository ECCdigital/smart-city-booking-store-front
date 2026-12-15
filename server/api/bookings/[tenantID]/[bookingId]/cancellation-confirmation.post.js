import { trimmedString } from "~~/server/utils/cancellationPayload.js";
import { fetchSentCancellationRequest } from "~~/server/utils/cancellationRequest.js";

/**
 * Confirms the cancellation request `hookId` of the body: this cancels. The
 * backend does it on a GET; here it is a POST, so no prefetch or reload
 * cancels.
 *
 * Answers the bookings with their `outcome`. Refusals, in the order the
 * backend checks them: 404 `booking_hook_not_found`, 409 `booking_ended`, 403
 * `booking_user_cancellation_disabled`, 409 `invalid_transition` or
 * `cancellation_request_changed`.
 */
export default defineEventHandler(async (event) => {
  const body = await readBody(event);

  const data = await fetchSentCancellationRequest(
    event,
    trimmedString(body?.hookId),
    "release",
    "Failed to confirm cancellation",
  );
  return { success: true, data };
});
