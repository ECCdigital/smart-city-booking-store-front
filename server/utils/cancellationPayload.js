const BANK_DETAIL_FIELDS = ["accountHolder", "iban", "bic", "bankName"];

/** The string without blanks around it; "" for anything else. */
export function trimmedString(value) {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * What the backend reads of a cancellation, direct or requested: the reason
 * (it refuses an empty one) and the bank details, all optional, empty ones
 * left out. Nothing else of the body goes through.
 */
export function cancellationPayloadOf(body) {
  const payload = { reason: trimmedString(body?.reason) };

  const bankDetails = {};
  for (const field of BANK_DETAIL_FIELDS) {
    const value = trimmedString(body?.bankDetails?.[field]);
    if (value) {
      bankDetails[field] = value;
    }
  }
  if (Object.keys(bankDetails).length > 0) {
    payload.bankDetails = bankDetails;
  }
  return payload;
}
