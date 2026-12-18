/**
 * Whether a booking's payment provider pays online over a payment page of
 * its own: pmPayment, GiroCockpit or ePayBL. The invoice (stored as
 * "invoice", 1 or "1"), an empty and an unknown provider do not.
 * The checkout and „Jetzt bezahlen“ on the booking details share this rule.
 */
export function isOnlinePaymentProvider(provider: unknown): boolean {
  if (provider == null) return false;
  const lower = String(provider).trim().toLowerCase();
  return (
    lower === "pmpayment" || lower === "girocockpit" || lower.includes("epaybl")
  );
}
