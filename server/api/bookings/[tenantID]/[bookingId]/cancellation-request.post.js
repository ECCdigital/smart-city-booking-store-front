import {
  cancellationPayloadOf,
  trimmedString,
} from "~~/server/utils/cancellationPayload.js";
import { fetchCancellationRequest } from "~~/server/utils/cancellationRequest.js";

/**
 * The cancellation request of whoever holds the link of a booking mail. The
 * booking stays as it is until the link of a second mail confirms it.
 *
 * 201 on success. Refusals, in the order the backend checks them: 404
 * `booking_not_found` (the token), 409 `booking_ended`, 403
 * `booking_user_cancellation_disabled`, 400 `reason_required`,
 * `iban_invalid` or `bic_invalid`, 409 `invalid_transition`. The error body
 * is `{ code, message }`.
 *
 * The backend drops the bank details of a booking that is not paid.
 */
export default defineEventHandler(async (event) => {
  const body = (await readBody(event)) ?? {};

  await fetchCancellationRequest(
    event,
    {
      method: "POST",
      body: { token: trimmedString(body.token), ...cancellationPayloadOf(body) },
    },
    "Failed to request cancellation",
  );
  setResponseStatus(event, 201);
  return { success: true };
});
