import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "~~/i18n/locales/de.json";
import en from "~~/i18n/locales/en.json";
import {
  REFUND_METHOD,
  WITHDRAWAL_FAILURE,
  WITHDRAWAL_SCOPE,
  offersSeriesWithdrawal,
  openWithdrawalRequestOf,
  readWithdrawalForm,
  resolveWithdrawalFailure,
  withdrawalFormErrorsOf,
  withdrawalMenuItemOf,
  withdrawalRequestBodyOf,
  withdrawalScopeOf,
  withdrawalTargetOf,
  withoutWithdrawalToken,
} from "~/utils/bookingWithdrawal.js";
import { ibanEndingOf, maskIban } from "~/utils/iban.js";

// The withdrawal form: where the action leads,
// the open withdrawal request, the form's checks and the backend's answers.

const MAILTO = "mailto:amt@stadt.de?subject=Widerruf%20der%20Buchung%20B-1";
const FORM_URL = "https://buchen.stadt.de/withdrawal/tenant1/B-1?token=abc";
const VALID_IBAN = "DE89 3704 0044 0532 0130 00";

function bookingOf(overrides = {}) {
  return {
    id: "B-1",
    tenantId: "tenant1",
    status: "confirmed",
    withdrawalUrl: FORM_URL,
    ...overrides,
  };
}

const OPEN_HOOK = {
  type: "WITHDRAWAL_REQUEST",
  timeCreated: 1_780_000_000_000,
  payload: {
    refundMethod: "BANK_TRANSFER",
    bankDetails: { iban: "****3000", accountHolder: "***" },
  },
};

describe("withdrawalTargetOf", () => {
  it("leads to the form here where the backend names the storefront", () => {
    expect(withdrawalTargetOf(bookingOf())).toEqual({
      kind: "form",
      to: "/withdrawal/tenant1/B-1",
    });
  });

  it("keeps the mail where the instance has no storefront", () => {
    expect(withdrawalTargetOf(bookingOf({ withdrawalUrl: MAILTO }))).toEqual({
      kind: "mail",
      href: MAILTO,
    });
  });

  it("encodes the path segments", () => {
    expect(
      withdrawalTargetOf(bookingOf({ tenantId: "a/b", id: "B 1" }))?.to,
    ).toBe("/withdrawal/a%2Fb/B%201");
  });

  it("offers nothing where the backend offers none or the booking is not live", () => {
    expect(withdrawalTargetOf(bookingOf({ withdrawalUrl: null }))).toBeNull();
    expect(withdrawalTargetOf(bookingOf({ status: "cancelled" }))).toBeNull();
    expect(
      withdrawalTargetOf(bookingOf({ withdrawalUrl: "javascript:alert(1)" })),
    ).toBeNull();
  });

  it("offers nothing while a withdrawal request is open", () => {
    expect(withdrawalTargetOf(bookingOf({ hooks: [OPEN_HOOK] }))).toBeNull();
  });
});

describe("withdrawalMenuItemOf", () => {
  const t = createI18n({ legacy: false, locale: "de", messages: { de, en } })
    .global.t;

  it("leads to the form with the form's hint", () => {
    expect(withdrawalMenuItemOf(bookingOf(), t)).toEqual({
      label: "Buchung widerrufen",
      slot: "withdrawal",
      hint: de.booking.withdrawal.hintForm,
      icon: "i-lucide-file-pen-line",
      to: "/withdrawal/tenant1/B-1",
    });
  });
});

describe("openWithdrawalRequestOf", () => {
  it("reads the hook into date, refund and masked IBAN", () => {
    expect(openWithdrawalRequestOf(bookingOf({ hooks: [OPEN_HOOK] }))).toEqual({
      timeCreated: 1_780_000_000_000,
      refundMethod: "BANK_TRANSFER",
      ibanMasked: "****3000",
    });
  });

  it("answers null without the hook, and for a booking no longer live", () => {
    expect(openWithdrawalRequestOf(bookingOf())).toBeNull();
    expect(
      openWithdrawalRequestOf(bookingOf({ hooks: [{ type: "REJECT" }] })),
    ).toBeNull();
    expect(
      openWithdrawalRequestOf(
        bookingOf({ status: "cancelled", hooks: [OPEN_HOOK] }),
      ),
    ).toBeNull();
  });
});

describe("readWithdrawalForm", () => {
  const answer = {
    booking: {
      id: "B-1",
      tenantId: "tenant1",
      title: "Sporthalle",
      timeBegin: 1,
      timeEnd: 2,
    },
    tenantName: "Stadt",
    group: {
      id: "G-1",
      bookingCount: 4,
      withdrawableCount: 3,
      paid: true,
      paidCount: 2,
      amountEur: 60,
    },
    paid: true,
    amountEur: 30,
    withdrawalOffered: true,
    openRequest: null,
  };

  it("reads the backend's answer", () => {
    expect(readWithdrawalForm(answer)).toEqual({
      booking: {
        id: "B-1",
        tenantId: "tenant1",
        title: "Sporthalle",
        bookableTitles: ["Sporthalle"],
        timeBegin: 1,
        timeEnd: 2,
      },
      tenantName: "Stadt",
      group: {
        id: "G-1",
        bookingCount: 4,
        withdrawableCount: 3,
        paid: true,
        paidCount: 2,
        amountEur: 60,
        free: false,
      },
      paid: true,
      free: false,
      amountEur: 30,
      withdrawalOffered: true,
      openRequest: null,
    });
  });

  it("reads an older answer's series without the dates still open", () => {
    const read = readWithdrawalForm({
      ...answer,
      group: { id: "G-1", bookingCount: 4 },
    });
    expect(read.group).toEqual({
      id: "G-1",
      bookingCount: 4,
      withdrawableCount: 0,
      paid: false,
      paidCount: 0,
      amountEur: null,
      free: false,
    });
  });

  it("knows no refund step for an unpaid booking and no series without a group", () => {
    const read = readWithdrawalForm({ ...answer, paid: false, group: null });
    expect(read.paid).toBe(false);
    expect(read.group).toBeNull();
  });

  it("is not offered unless the backend says so", () => {
    const { withdrawalOffered, ...rest } = answer;
    expect(withdrawalOffered).toBe(true);
    expect(readWithdrawalForm(rest).withdrawalOffered).toBe(false);
  });

  it("reads an open request", () => {
    expect(
      readWithdrawalForm({
        ...answer,
        openRequest: { timeCreated: 5, refundMethod: "ORIGINAL_PAYMENT" },
      }).openRequest,
    ).toEqual({ timeCreated: 5, refundMethod: "ORIGINAL_PAYMENT", ibanMasked: "" });
  });

  it("lists every object booked", () => {
    expect(
      readWithdrawalForm({
        ...answer,
        booking: {
          ...answer.booking,
          title: "Sporthalle, Beamer",
          bookableTitles: ["Sporthalle", "Beamer", " "],
        },
      }).booking.bookableTitles,
    ).toEqual(["Sporthalle", "Beamer"]);
  });

  // A free booking is unpaid too; only its price of 0 tells the two apart
  // (ECCdigital/tickets#1777).
  it("knows a booking with a price of 0 as free", () => {
    const read = readWithdrawalForm({
      ...answer,
      booking: { ...answer.booking, priceEur: 0 },
      paid: false,
      amountEur: null,
    });
    expect(read).toMatchObject({ paid: false, free: true, amountEur: null });
  });

  it("knows a paid booking and an unpaid one with a price as not free", () => {
    const paid = readWithdrawalForm({
      ...answer,
      booking: { ...answer.booking, priceEur: 30 },
    });
    expect(paid).toMatchObject({ paid: true, free: false, amountEur: 30 });
    const unpaid = readWithdrawalForm({
      ...answer,
      booking: { ...answer.booking, priceEur: 30 },
      paid: false,
      amountEur: null,
    });
    expect(unpaid).toMatchObject({ paid: false, free: false });
  });

  it("knows a booking without a price as not free, as from an older backend", () => {
    for (const priceEur of [undefined, null, ""]) {
      const read = readWithdrawalForm({
        ...answer,
        booking: { ...answer.booking, priceEur },
        paid: false,
        amountEur: null,
      });
      expect(read.free).toBe(false);
    }
  });

  it("knows a series whose open dates cost nothing as free", () => {
    const series = (priceEur) =>
      readWithdrawalForm({
        ...answer,
        group: {
          ...answer.group,
          paid: false,
          paidCount: 0,
          amountEur: null,
          priceEur,
        },
      }).group.free;
    expect(series(0)).toBe(true);
    expect(series(45)).toBe(false);
    expect(series(undefined)).toBe(false);
  });

  it("answers null without a booking", () => {
    expect(readWithdrawalForm(null)).toBeNull();
    expect(readWithdrawalForm({})).toBeNull();
  });
});

describe("withdrawalFormErrorsOf", () => {
  const bank = {
    refundMethod: REFUND_METHOD.BANK,
    accountHolder: "Erika Mustermann",
    iban: VALID_IBAN,
    bic: "",
    consent: true,
  };

  it("asks nothing of an unpaid booking", () => {
    expect(withdrawalFormErrorsOf({}, { paid: false })).toEqual({});
  });

  it("asks a paid booking for the refund", () => {
    expect(withdrawalFormErrorsOf({}, { paid: true })).toEqual({
      refundMethod: "booking.withdrawal.form.refundMethodRequired",
    });
    expect(
      withdrawalFormErrorsOf(
        { refundMethod: REFUND_METHOD.ORIGINAL },
        { paid: true },
      ),
    ).toEqual({});
  });

  it("accepts a complete transfer, the BIC optional", () => {
    expect(withdrawalFormErrorsOf(bank, { paid: true })).toEqual({});
    expect(
      withdrawalFormErrorsOf({ ...bank, bic: "COBADEFFXXX" }, { paid: true }),
    ).toEqual({});
  });

  it("names every missing or wrong field of the transfer", () => {
    expect(
      withdrawalFormErrorsOf(
        { refundMethod: REFUND_METHOD.BANK, accountHolder: " " },
        { paid: true },
      ),
    ).toEqual({
      accountHolder: "booking.withdrawal.form.accountHolderRequired",
      iban: "booking.withdrawal.form.ibanRequired",
      consent: "booking.withdrawal.form.consentRequired",
    });
    expect(
      withdrawalFormErrorsOf(
        { ...bank, iban: "DE89 3704 0044 0532 0130 01", bic: "COBA" },
        { paid: true },
      ),
    ).toEqual({
      iban: "booking.withdrawal.form.ibanInvalid",
      bic: "booking.withdrawal.form.bicInvalid",
    });
  });

  it("names messages that exist in both languages", () => {
    const keys = Object.values(
      withdrawalFormErrorsOf(
        { refundMethod: REFUND_METHOD.BANK, iban: "x", bic: "x" },
        { paid: true },
      ),
    ).concat("booking.withdrawal.form.refundMethodRequired");
    for (const key of keys) {
      const name = key.split(".").pop();
      expect(de.booking.withdrawal.form[name]).toBeTruthy();
      expect(en.booking.withdrawal.form[name]).toBeTruthy();
    }
  });
});

describe("withdrawalScopeOf", () => {
  const details = readWithdrawalForm({
    booking: { id: "B-1" },
    group: {
      id: "G-1",
      bookingCount: 4,
      withdrawableCount: 3,
      paid: true,
      paidCount: 2,
      amountEur: 60,
    },
    paid: false,
    withdrawalOffered: true,
  });

  it("offers the series where more than this date is still open", () => {
    expect(offersSeriesWithdrawal(details)).toBe(true);
    expect(
      offersSeriesWithdrawal({
        ...details,
        group: { ...details.group, withdrawableCount: 1 },
      }),
    ).toBe(false);
    expect(offersSeriesWithdrawal({ ...details, group: null })).toBe(false);
  });

  it("takes the figures of the booking or of the series' open dates", () => {
    expect(withdrawalScopeOf(details, WITHDRAWAL_SCOPE.BOOKING)).toEqual({
      paid: false,
      amountEur: null,
      paidCount: 0,
      free: false,
    });
    // Of the three open dates two are paid: the 60 € are theirs.
    expect(withdrawalScopeOf(details, WITHDRAWAL_SCOPE.SERIES)).toEqual({
      paid: true,
      amountEur: 60,
      paidCount: 2,
      free: false,
    });
  });

  it("takes whether the booking or the series' open dates are free", () => {
    const free = readWithdrawalForm({
      booking: { id: "B-1", priceEur: 0 },
      group: {
        id: "G-1",
        bookingCount: 4,
        withdrawableCount: 3,
        paid: false,
        paidCount: 0,
        priceEur: 0,
      },
      paid: false,
    });
    expect(withdrawalScopeOf(free, WITHDRAWAL_SCOPE.BOOKING).free).toBe(true);
    expect(withdrawalScopeOf(free, WITHDRAWAL_SCOPE.SERIES).free).toBe(true);
    expect(withdrawalScopeOf(details, WITHDRAWAL_SCOPE.BOOKING).free).toBe(
      false,
    );
    expect(withdrawalScopeOf(details, WITHDRAWAL_SCOPE.SERIES).free).toBe(
      false,
    );
  });
});

describe("withdrawalRequestBodyOf", () => {
  it("sends only the token for an unpaid booking", () => {
    expect(
      withdrawalRequestBodyOf(
        { refundMethod: REFUND_METHOD.BANK, iban: VALID_IBAN },
        { paid: false, token: "abc" },
      ),
    ).toEqual({ token: "abc" });
  });

  it("names the series where it is withdrawn as a whole", () => {
    expect(
      withdrawalRequestBodyOf(
        {},
        { paid: false, scope: WITHDRAWAL_SCOPE.SERIES },
      ),
    ).toEqual({ scope: "series" });
    expect(
      withdrawalRequestBodyOf(
        {},
        { paid: false, scope: WITHDRAWAL_SCOPE.BOOKING },
      ),
    ).toEqual({});
  });

  it("sends the original payment as a note, without bank details", () => {
    expect(
      withdrawalRequestBodyOf(
        { refundMethod: REFUND_METHOD.ORIGINAL, iban: VALID_IBAN },
        { paid: true },
      ),
    ).toEqual({ refundMethod: "ORIGINAL_PAYMENT" });
  });

  it("sends the transfer with normalised bank details and the consent", () => {
    expect(
      withdrawalRequestBodyOf(
        {
          refundMethod: REFUND_METHOD.BANK,
          accountHolder: " Erika Mustermann ",
          iban: VALID_IBAN,
          bic: "",
          consent: true,
        },
        { paid: true },
      ),
    ).toEqual({
      refundMethod: "BANK_TRANSFER",
      bankDetails: {
        accountHolder: "Erika Mustermann",
        iban: "DE89370400440532013000",
      },
      consent: true,
    });
  });
});

describe("the message to the tenant", () => {
  it("goes with the request trimmed, and not at all when empty", () => {
    expect(
      withdrawalRequestBodyOf({ message: "  Bitte rasch.  " }, { paid: false }),
    ).toEqual({ message: "Bitte rasch." });
    expect(withdrawalRequestBodyOf({ message: "   " }, { paid: false })).toEqual(
      {},
    );
  });

  it("is cut at 2000 characters", () => {
    expect(
      withdrawalRequestBodyOf({ message: "x".repeat(2500) }, { paid: false })
        .message,
    ).toHaveLength(2000);
  });
});

describe("resolveWithdrawalFailure", () => {
  function errorOf(statusCode, code) {
    return { statusCode, data: { data: code ? { code } : undefined } };
  }

  it("puts the backend's field checks on their field", () => {
    expect(resolveWithdrawalFailure(errorOf(400, "iban_invalid"))).toEqual({
      kind: WITHDRAWAL_FAILURE.FIELD,
      field: "iban",
      messageKey: "booking.withdrawal.form.ibanInvalid",
    });
    expect(resolveWithdrawalFailure(errorOf(400, "consent_required")).field).toBe(
      "consent",
    );
  });

  it("knows an open request, a withdrawal no longer offered and a wrong link", () => {
    expect(
      resolveWithdrawalFailure(errorOf(409, "withdrawal_request_open")).kind,
    ).toBe(WITHDRAWAL_FAILURE.ALREADY_OPEN);
    expect(
      resolveWithdrawalFailure(errorOf(403, "withdrawal_not_offered")).kind,
    ).toBe(WITHDRAWAL_FAILURE.NOT_OFFERED);
    expect(resolveWithdrawalFailure(errorOf(409, "invalid_transition")).kind).toBe(
      WITHDRAWAL_FAILURE.NOT_OFFERED,
    );
    for (const status of [401, 403, 404]) {
      expect(resolveWithdrawalFailure(errorOf(status)).kind).toBe(
        WITHDRAWAL_FAILURE.INVALID_LINK,
      );
    }
  });

  it("leaves everything else to a new attempt", () => {
    expect(resolveWithdrawalFailure(errorOf(500))).toBeNull();
    expect(resolveWithdrawalFailure(errorOf(400, "something"))).toBeNull();
    expect(resolveWithdrawalFailure(undefined)).toBeNull();
  });
});

describe("the IBAN in the status", () => {
  it("is masked but for its last four characters", () => {
    expect(maskIban(VALID_IBAN)).toBe("******************3000");
  });

  it("names its ending from a plain or masked IBAN", () => {
    expect(ibanEndingOf(VALID_IBAN)).toBe("3000");
    expect(ibanEndingOf("DE89 **** **** 3000")).toBe("3000");
    expect(ibanEndingOf("")).toBe("");
  });
});

describe("withoutWithdrawalToken", () => {
  it("keeps the form's token out of the navigation's links", () => {
    expect(
      withoutWithdrawalToken("/withdrawal/tenant1/B-1", {
        token: "abc",
        lang: "en",
      }),
    ).toEqual({ lang: "en" });
  });

  it("leaves every other page's query as it is", () => {
    const query = { token: "abc" };
    expect(withoutWithdrawalToken("/password/reset", query)).toBe(query);
    expect(withoutWithdrawalToken("/withdrawal/t/B", { a: "1" })).toEqual({
      a: "1",
    });
  });
});
