const BANK_DETAIL_FIELDS = [
  "accountHolder",
  "iban",
  "bic",
  "bankName",
] as const;

type BankDetails = Partial<Record<(typeof BANK_DETAIL_FIELDS)[number], string>>;

export type CancellationPayload = {
  reason: string;
  bankDetails?: BankDetails;
};

/** The string without blanks around it; "" for anything else. */
export function trimmedString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * What the backend reads of a cancellation, direct or requested: the reason
 * (it refuses an empty one) and the bank details, all optional, empty ones
 * left out. Nothing else of the body goes through.
 */
export function cancellationPayloadOf(body: unknown): CancellationPayload {
  const { reason, bankDetails: entered } = (body ?? {}) as {
    reason?: unknown;
    bankDetails?: Record<string, unknown> | null;
  };
  const payload: CancellationPayload = { reason: trimmedString(reason) };

  const bankDetails: BankDetails = {};
  for (const field of BANK_DETAIL_FIELDS) {
    const value = trimmedString(entered?.[field]);
    if (value) {
      bankDetails[field] = value;
    }
  }
  if (Object.keys(bankDetails).length > 0) {
    payload.bankDetails = bankDetails;
  }
  return payload;
}
