import { describe, expect, it } from "vitest";

import {
  BANK_MODE,
  cancellationBodyOf,
  cancellationFormErrorsOf,
  emptyCancellationForm,
  keptFieldErrorsOf,
} from "~/utils/cancellationForm.js";

// The reason and the bank details a cancellation asks for, in the dialog of
// the account and on the cancellation page.

const IBAN = "DE89 3704 0044 0532 0130 00";
const formOf = (overrides = {}) => ({
  ...emptyCancellationForm(),
  reason: "Krank",
  ...overrides,
});
const withBank = (overrides = {}) =>
  formOf({ bankMode: BANK_MODE.FORM, iban: IBAN, ...overrides });

describe("cancellationFormErrorsOf", () => {
  it("asks for a reason, more than blanks", () => {
    for (const reason of ["", "   ", "\n"]) {
      expect(cancellationFormErrorsOf(formOf({ reason }), { paid: false })).toEqual(
        { reason: "booking.cancellation.reasonRequired" },
      );
    }
    expect(cancellationFormErrorsOf(formOf(), { paid: false })).toEqual({});
  });

  it("names a wrong IBAN and a wrong BIC", () => {
    const form = withBank({ iban: "DE89 3704 0044 0532 0130 01", bic: "COBA" });

    expect(cancellationFormErrorsOf(form, { paid: true })).toEqual({
      iban: "booking.cancellation.ibanInvalid",
      bic: "booking.cancellation.bicInvalid",
    });
  });

  it("leaves every bank field optional", () => {
    expect(
      cancellationFormErrorsOf(withBank({ iban: "", bic: "" }), { paid: true }),
    ).toEqual({});
  });

  it("checks no bank field the form does not ask for", () => {
    const wrong = withBank({ iban: "DE00", bic: "X" });

    expect(
      cancellationFormErrorsOf(
        { ...wrong, bankMode: BANK_MODE.EMAIL },
        { paid: true },
      ),
    ).toEqual({});
    expect(cancellationFormErrorsOf(wrong, { paid: false })).toEqual({});
  });
});

describe("cancellationBodyOf", () => {
  it("sends the reason and the bank details of a paid booking", () => {
    const form = withBank({
      reason: "  Krank ",
      accountHolder: " Erika Musterfrau ",
      iban: "de89 3704 0044 0532 0130 00",
      bic: "cobadeffxxx",
      bankName: " Musterbank ",
    });

    expect(cancellationBodyOf(form, { paid: true })).toEqual({
      reason: "Krank",
      bankDetails: {
        accountHolder: "Erika Musterfrau",
        iban: "DE89370400440532013000",
        bic: "COBADEFFXXX",
        bankName: "Musterbank",
      },
    });
  });

  it("sends the reason alone to settle by e-mail, and for an unpaid booking", () => {
    expect(
      cancellationBodyOf(withBank({ bankMode: BANK_MODE.EMAIL }), {
        paid: true,
      }),
    ).toEqual({ reason: "Krank" });
    expect(cancellationBodyOf(withBank(), { paid: false })).toEqual({
      reason: "Krank",
    });
  });
});

describe("cancellationBodyOf with a choice of scope", () => {
  it.each(["booking", "series"])("carries the choice: %s", (scope) => {
    expect(cancellationBodyOf(formOf(), { paid: false, scope })).toEqual({
      reason: "Krank",
      scope,
    });
  });

  it("stays as it was without a choice", () => {
    expect(
      cancellationBodyOf(formOf(), { paid: false, scope: undefined }),
    ).toStrictEqual({ reason: "Krank" });
  });
});

describe("keptFieldErrorsOf", () => {
  const errors = {
    reason: "booking.cancellation.reasonRequired",
    iban: "booking.cancellation.ibanInvalid",
  };

  it("keeps the backend's verdict until the field changes", () => {
    const before = withBank();

    expect(
      keptFieldErrorsOf(errors, withBank({ bic: "COBADEFFXXX" }), before, {
        paid: true,
      }),
    ).toEqual(errors);
    expect(
      keptFieldErrorsOf(errors, withBank({ iban: "DE" }), before, {
        paid: true,
      }),
    ).toEqual({ reason: errors.reason });
    expect(
      keptFieldErrorsOf(errors, withBank({ reason: "Kränker" }), before, {
        paid: true,
      }),
    ).toEqual({ iban: errors.iban });
  });

  it("drops it on a bank field no longer asked for", () => {
    const before = withBank();
    const now = { ...before, bankMode: BANK_MODE.EMAIL };

    expect(keptFieldErrorsOf(errors, now, before, { paid: true })).toEqual({
      reason: errors.reason,
    });
    expect(keptFieldErrorsOf(errors, before, before, { paid: false })).toEqual({
      reason: errors.reason,
    });
  });
});
