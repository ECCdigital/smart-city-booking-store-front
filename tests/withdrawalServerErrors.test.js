import { describe, expect, it } from "vitest";
import { keptServerErrorsOf } from "~/utils/bookingWithdrawal.js";

/**
 * The backend's verdict on a field stays until the field changes; with a
 * refund other than the transfer, a verdict on a hidden bank field goes, so
 * it cannot block sending.
 */
describe("keptServerErrorsOf", () => {
  const bank = { refundMethod: "BANK_TRANSFER", iban: "DE00", message: "" };
  const ibanInvalid = { iban: "booking.withdrawal.form.ibanInvalid" };

  it("keeps the verdict on an unchanged field of the transfer", () => {
    expect(keptServerErrorsOf(ibanInvalid, { ...bank }, bank)).toEqual(
      ibanInvalid,
    );
  });

  it("drops it once the field changes", () => {
    expect(
      keptServerErrorsOf(ibanInvalid, { ...bank, iban: "DE89" }, bank),
    ).toEqual({});
  });

  it("drops a bank field's verdict when the original payment is chosen", () => {
    expect(
      keptServerErrorsOf(
        ibanInvalid,
        { ...bank, refundMethod: "ORIGINAL_PAYMENT" },
        bank,
      ),
    ).toEqual({});
  });

  it("keeps a verdict outside the bank fields with any refund", () => {
    const refund = {
      refundMethod: "booking.withdrawal.form.refundMethodRequired",
    };
    const now = { ...bank, refundMethod: "ORIGINAL_PAYMENT" };
    expect(keptServerErrorsOf(refund, now, now)).toEqual(refund);
  });
});

describe("keptServerErrorsOf for unpaid dates", () => {
  it("drops every refund field's verdict once the chosen dates are unpaid", () => {
    const bank = { refundMethod: "BANK_TRANSFER", iban: "DE00" };
    const errors = {
      iban: "booking.withdrawal.form.ibanInvalid",
      refundMethod: "booking.withdrawal.form.refundMethodRequired",
    };
    expect(keptServerErrorsOf(errors, bank, bank, { paid: false })).toEqual({});
    expect(keptServerErrorsOf(errors, bank, bank, { paid: true })).toEqual(
      errors,
    );
  });
});
