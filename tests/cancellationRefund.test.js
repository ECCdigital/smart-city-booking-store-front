import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import {
  refundFiguresOf,
  refundHintsOf,
} from "~/utils/cancellationRefund.js";
import de from "~~/i18n/locales/de.json";
import en from "~~/i18n/locales/en.json";

// What the cancellation dialog of the account and the cancellation page say
// about the refund of the backend's preview.

const PAID = {
  originalAmountEur: 40,
  refundAmountEur: 10,
  cancellationFeeEur: 30,
  suggestedRefundPercentage: 25,
  appliedRefundPercentage: 25,
  hoursBeforeStart: 60,
  appliedTierHours: 48,
  timeBeforeStart: { days: 2, hours: 12 },
};
const UNPAID_NO_FEE = {
  originalAmountEur: 40,
  refundAmountEur: 40,
  cancellationFeeEur: 0,
  appliedRefundPercentage: 100,
  appliedTierHours: null,
  timeBeforeStart: { days: 6, hours: 0 },
};

/** The sums over the dates of a series: no percentage, tier or time. */
const SUMS = {
  originalAmountEur: 80,
  refundAmountEur: 20,
  cancellationFeeEur: 60,
};

function textsOf(locale) {
  const { t } = createI18n({ legacy: false, locale, messages: { de, en } })
    .global;
  return { t, formatPrice: (amount) => `${amount.toFixed(2)} €` };
}

describe("refundFiguresOf", () => {
  it("names what is retained of a paid booking and what comes back", () => {
    expect(refundFiguresOf(PAID, { paid: true })).toEqual({
      free: false,
      feeDue: false,
      line: { labelKey: "booking.cancellation.fee", percent: 75, amountEur: 30 },
      total: { labelKey: "booking.cancellation.refund", amountEur: 10 },
    });
  });

  it("names what drops of an unpaid booking and what stays to pay", () => {
    expect(refundFiguresOf(PAID, { paid: false })).toEqual({
      free: false,
      feeDue: true,
      line: {
        labelKey: "booking.cancellation.dropped",
        percent: 25,
        amountEur: 10,
      },
      total: { labelKey: "booking.cancellation.dueNow", amountEur: 30 },
    });
  });

  it("tells an unpaid booking without a fee and a free one apart", () => {
    expect(refundFiguresOf(UNPAID_NO_FEE, { paid: false })).toMatchObject({
      free: false,
      feeDue: false,
    });
    expect(
      refundFiguresOf({ ...UNPAID_NO_FEE, originalAmountEur: 0 }, { paid: false }),
    ).toMatchObject({ free: true, feeDue: false });
  });

  it("names no percentage where the preview has none", () => {
    for (const preview of [
      SUMS,
      {
        ...SUMS,
        appliedRefundPercentage: null,
        suggestedRefundPercentage: null,
      },
    ]) {
      expect(refundFiguresOf(preview, { paid: true }).line).toEqual({
        labelKey: "booking.cancellation.fee",
        percent: null,
        amountEur: 60,
      });
      expect(refundFiguresOf(preview, { paid: false }).line.percent).toBeNull();
    }
  });

  it("knows the labels while the preview is still missing", () => {
    expect(refundFiguresOf(null, { paid: true })).toEqual({
      free: false,
      feeDue: false,
      line: {
        labelKey: "booking.cancellation.fee",
        percent: null,
        amountEur: undefined,
      },
      total: { labelKey: "booking.cancellation.refund", amountEur: undefined },
    });
  });
});

describe("refundHintsOf", () => {
  const hintsOf = (preview, paid, locale = "de") =>
    refundHintsOf(preview, { paid, tenant: "Stadt" }, textsOf(locale));

  it("names the tier a refund follows", () => {
    expect(hintsOf(PAID, true).tier).toBe(
      "Es gilt die Erstattungsstufe „bis 2 Tage vor Beginn“: Stadt erstattet 25 % des Betrags. Es werden somit 75 % des Betrages einbehalten.",
    );
    expect(hintsOf({ ...PAID, appliedTierHours: 0 }, true, "en").tier).toBe(
      "The refund tier “up to the start” applies: Stadt refunds 25 % of the amount. So 75 % of the amount is retained.",
    );
  });

  it("names a tier in hours where it is no whole number of days", () => {
    expect(hintsOf({ ...PAID, appliedTierHours: 36 }, true).tier).toContain(
      "„bis 36 Stunden vor Beginn“",
    );
  });

  it("says where the time is below the lowest deadline, or the booking has begun", () => {
    const tierOf = (hoursBeforeStart, appliedTierHours, paid, locale) =>
      hintsOf({ ...PAID, hoursBeforeStart, appliedTierHours }, paid, locale)
        .tier;

    expect(tierOf(5, 48, true)).toContain("„unter 2 Tagen vor Beginn“");
    expect(tierOf(5, 24, true)).toContain("„unter 1 Tag vor Beginn“");
    expect(tierOf(5, 36, false)).toBe(
      "Es gilt die Erstattungsstufe „unter 36 Stunden vor Beginn“.",
    );
    expect(tierOf(-3, 48, true)).toContain("„unter 2 Tagen vor Beginn“");
    expect(tierOf(-3, 0, true)).toContain("„nach Beginn“");
    expect(tierOf(48, 48, true)).toContain("„bis 2 Tage vor Beginn“");
    expect(tierOf(0, 0, true)).toContain("„bis zum Beginn“");

    expect(tierOf(5, 48, true, "en")).toContain(
      "“less than 2 days before the start”",
    );
    expect(tierOf(0, 1, true, "en")).toContain(
      "“less than 1 hour before the start”",
    );
    expect(tierOf(-3, 0, true, "en")).toContain("“after the start”");
  });

  it("names the share alone where no tier applies", () => {
    expect(hintsOf({ ...PAID, appliedTierHours: null }, true).tier).toBe(
      "Stadt erstattet 25 % des Betrags. Es werden somit 75 % des Betrages einbehalten.",
    );
    expect(hintsOf({ ...PAID, appliedTierHours: null }, false).tier).toBe("");
  });

  it("says what an unpaid booking still costs", () => {
    expect(hintsOf(PAID, false)).toEqual({
      tier: "Es gilt die Erstattungsstufe „bis 2 Tage vor Beginn“.",
      unpaid:
        "Diese Buchung wurde noch nicht bezahlt. Da Sie 2 Tage und 12 Stunden vor Buchungsbeginn stornieren, entfallen 25 % des Betrags. Ein Betrag von 30.00 € bleibt zu zahlen.",
    });
    expect(hintsOf(UNPAID_NO_FEE, false).unpaid).toBe(
      "Diese Buchung wurde noch nicht bezahlt. Da Sie 6 Tage vor Buchungsbeginn stornieren, entfällt der gesamte Betrag. Es fallen für Sie somit keine Kosten an.",
    );
  });

  it("leaves the time out once the booking has begun", () => {
    expect(hintsOf({ ...PAID, timeBeforeStart: null }, false).unpaid).toBe(
      "Diese Buchung wurde noch nicht bezahlt. Es entfallen 25 % des Betrags. Ein Betrag von 30.00 € bleibt zu zahlen.",
    );
  });

  it("names no share of a paid booking where the preview has none", () => {
    expect(hintsOf(SUMS, true)).toEqual({ tier: "", unpaid: "" });
  });

  it("says what several unpaid dates still cost, in amounts", () => {
    const severalOf = (preview, paid, locale = "de") =>
      refundHintsOf(
        preview,
        { paid, tenant: "Stadt", several: true },
        textsOf(locale),
      );

    expect(severalOf(SUMS, false)).toEqual({
      tier: "",
      unpaid:
        "Diese Termine wurden noch nicht bezahlt. 20.00 € entfallen, 60.00 € bleiben zu zahlen.",
    });
    expect(
      severalOf(
        { ...SUMS, refundAmountEur: 80, cancellationFeeEur: 0 },
        false,
      ).unpaid,
    ).toBe(
      "Diese Termine wurden noch nicht bezahlt. Der gesamte Betrag entfällt. Es fallen für Sie somit keine Kosten an.",
    );
    expect(severalOf(SUMS, false, "en").unpaid).toBe(
      "These dates have not been paid yet. 20.00 € drops, 60.00 € remains to be paid.",
    );
    expect(severalOf(SUMS, true).tier).toBe(
      "Stadt berechnet die Erstattung für jeden Termin einzeln.",
    );
  });

  it("is empty without a preview", () => {
    expect(hintsOf(null, true)).toEqual({ tier: "", unpaid: "" });
  });
});
