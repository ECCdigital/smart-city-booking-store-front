import { serverFetch } from "~~/server/api/utils/serverFetch.ts";
import { proxyErrorOf } from "~~/server/utils/proxyError";

const REFUND_METHODS = ["ORIGINAL_PAYMENT", "BANK_TRANSFER"];
const MESSAGE_MAX_LENGTH = 2000;
const BANK_DETAIL_FIELDS = ["accountHolder", "iban", "bic"];

function trimmedString(value) {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * The withdrawal request of a booking, or with `scope: "series"` of every
 * date of its series still open: `POST /api/:tenant/bookings/:id/withdrawal-request`.
 * Authorised by the signed token from the booking mails or for the
 * signed-in owner.
 *
 * The backend keeps the request as a hook with the bank details encrypted;
 * the booking stays as it is until the tenant's staff decide. It checks IBAN
 * (mod 97) and BIC itself and answers, besides 200 on success: 400 with
 * `refund_method_required`, `account_holder_required`, `iban_invalid`,
 * `bic_invalid` or `consent_required`; 401, 403 or 404 for a wrong token or
 * someone else's booking; 403 `withdrawal_not_offered` (company, after 14
 * days, no longer live); 409 `withdrawal_request_open`. The error body is
 * `{ code, message }`.
 *
 * Besides, an optional `message` to the tenant (at most 2000 characters).
 * Only the fields the backend reads go through; empty ones are left out.
 */
export default defineEventHandler(async (event) => {
  const tenantID = getRouterParam(event, "tenantID");
  const bookingId = getRouterParam(event, "bookingId");
  const body = (await readBody(event)) ?? {};

  const payload = {};
  const token = trimmedString(body.token);
  if (token) {
    payload.token = token;
  }
  if (body.scope === "series") {
    payload.scope = "series";
  }
  const message = trimmedString(body.message).slice(0, MESSAGE_MAX_LENGTH);
  if (message) {
    payload.message = message;
  }
  if (REFUND_METHODS.includes(body.refundMethod)) {
    payload.refundMethod = body.refundMethod;
  }
  if (payload.refundMethod === "BANK_TRANSFER") {
    const bankDetails = {};
    for (const field of BANK_DETAIL_FIELDS) {
      const value = trimmedString(body.bankDetails?.[field]);
      if (value) {
        bankDetails[field] = value;
      }
    }
    payload.bankDetails = bankDetails;
    payload.consent = body.consent === true;
  }

  const { data, error } = await serverFetch(
    event,
    `/api/${encodeURIComponent(tenantID)}/bookings/${encodeURIComponent(
      bookingId,
    )}/withdrawal-request`,
    { method: "POST", body: payload },
  );

  if (error) {
    console.error("Error requesting withdrawal:", error);
    throw createError(proxyErrorOf(error, "Failed to request withdrawal"));
  }
  return data ?? { success: true };
});
