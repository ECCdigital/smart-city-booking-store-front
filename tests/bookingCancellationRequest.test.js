import { describe, expect, it } from "vitest";

import {
  CANCELLATION_REQUEST_FAILURE,
  blockedTextsOf,
  cancellationChoiceOf,
  offeredScopesOf,
  readCancellationView,
  resolveCancellationRequestFailure,
  standingRefusalOf,
} from "~/utils/bookingCancellationRequest.js";
import de from "~~/i18n/locales/de.json";
import en from "~~/i18n/locales/en.json";

// The cancellation page of the link in the booking mails: the backend's view
// of the booking and its refusals, as the page reads them.

const REFUND_PREVIEW = {
  bookingId: "JQDK-AUYG",
  originalAmountEur: 40,
  refundAmountEur: 10,
  cancellationFeeEur: 30,
  suggestedRefundPercentage: 25,
  appliedRefundPercentage: 25,
  hoursBeforeStart: 60,
  appliedTierHours: 0,
  timeBeforeStart: { days: 2, hours: 12 },
};

function viewOf(overrides = {}) {
  return {
    booking: {
      id: "JQDK-AUYG",
      tenantId: "stadthalle",
      title: "Großer Saal",
      bookableTitles: ["Großer Saal"],
      timeBegin: 1782032400000,
      timeEnd: 1782046800000,
    },
    tenantName: "Stadt Musterhausen",
    paid: true,
    cancellable: true,
    blockedReason: null,
    contactHint: null,
    refundPreview: REFUND_PREVIEW,
    openRequest: false,
    ...overrides,
  };
}

/** Two dates of a series as the view names them: without a booking number. */
const DATES = [1782032400000, 1782118800000].map((timeBegin) => ({
  title: "Großer Saal",
  bookableTitles: ["Großer Saal"],
  timeBegin,
  timeEnd: timeBegin + 4 * 60 * 60 * 1000,
}));
const SERIES_REFUND = {
  originalAmountEur: 80,
  refundAmountEur: 20,
  cancellationFeeEur: 60,
};
const seriesOf = (overrides = {}) => ({
  offered: true,
  bookings: DATES,
  paid: true,
  refundPreview: SERIES_REFUND,
  openRequest: false,
  ...overrides,
});
const NOT_OFFERED = {
  offered: false,
  bookings: [],
  paid: false,
  refundPreview: null,
  openRequest: false,
};

const blockedViewOf = (blockedReason, overrides = {}) =>
  viewOf({
    cancellable: false,
    blockedReason,
    refundPreview: null,
    ...overrides,
  });

/** A refused BFF request as `useApiClient` hands it on. */
function bffError(statusCode, code) {
  return { statusCode, data: { data: code ? { code, message: code } : {} } };
}

describe("readCancellationView", () => {
  it("reads the whole answer", () => {
    expect(readCancellationView(viewOf())).toEqual({
      booking: {
        id: "JQDK-AUYG",
        tenantId: "stadthalle",
        title: "Großer Saal",
        bookableTitles: ["Großer Saal"],
        timeBegin: 1782032400000,
        timeEnd: 1782046800000,
      },
      tenantName: "Stadt Musterhausen",
      paid: true,
      cancellable: true,
      blockedReason: null,
      contactHint: "",
      refundPreview: REFUND_PREVIEW,
      openRequest: false,
      series: null,
    });
  });

  it("names the open cancellation request", () => {
    expect(readCancellationView(viewOf({ openRequest: true })).openRequest).toBe(
      true,
    );
  });

  it.each(["cancelled", "rejected", "withdrawn", "ended", "policy"])(
    "names why the booking cannot be cancelled: %s",
    (reason) => {
      expect(readCancellationView(blockedViewOf(reason))).toMatchObject({
        cancellable: false,
        blockedReason: reason,
        refundPreview: null,
      });
    },
  );

  it("names the tenant's hint, trimmed", () => {
    const view = blockedViewOf("policy", {
      contactHint: " Bitte rufen Sie uns an: 0123 456789 ",
    });
    expect(readCancellationView(view).contactHint).toBe(
      "Bitte rufen Sie uns an: 0123 456789",
    );
  });

  it("fills in what is missing, and takes nothing for cancellable unsaid", () => {
    expect(readCancellationView({ booking: { id: "B-1" } })).toEqual({
      booking: {
        id: "B-1",
        tenantId: null,
        title: "",
        bookableTitles: [],
        timeBegin: null,
        timeEnd: null,
      },
      tenantName: "",
      paid: false,
      cancellable: false,
      blockedReason: null,
      contactHint: "",
      refundPreview: null,
      openRequest: false,
      series: null,
    });
  });

  it("reads the series the backend offers, its dates by time", () => {
    const { series } = readCancellationView(
      viewOf({ series: seriesOf({ bookings: [...DATES].reverse() }) }),
    );

    expect(series).toEqual({
      offered: true,
      bookings: DATES,
      paid: true,
      refundPreview: SERIES_REFUND,
      openRequest: false,
    });
  });

  it("keeps a date without a time, after the others", () => {
    const { series } = readCancellationView(
      viewOf({ series: seriesOf({ bookings: [{ title: "Beamer" }, DATES[0]] }) }),
    );

    expect(series.bookings).toEqual([
      DATES[0],
      {
        title: "Beamer",
        bookableTitles: ["Beamer"],
        timeBegin: null,
        timeEnd: null,
      },
    ]);
  });

  it("tells a series not offered from no series", () => {
    expect(
      readCancellationView(viewOf({ series: NOT_OFFERED })).series,
    ).toEqual(NOT_OFFERED);
    expect(readCancellationView(viewOf({ series: {} })).series).toEqual(
      NOT_OFFERED,
    );
  });

  it("drops a preview without its amounts and a reason it does not know", () => {
    expect(
      readCancellationView(viewOf({ refundPreview: { originalAmountEur: 40 } }))
        .refundPreview,
    ).toBeNull();
    expect(
      readCancellationView(blockedViewOf("moved_away")).blockedReason,
    ).toBeNull();
  });

  it.each([null, undefined, "", {}, { booking: null }, { booking: {} }])(
    "answers null without a booking (%o)",
    (answer) => {
      expect(readCancellationView(answer)).toBeNull();
    },
  );
});

describe("offeredScopesOf", () => {
  const scopesOf = (answer) => offeredScopesOf(readCancellationView(answer));

  it("offers the choice only where the backend offers the series", () => {
    expect(scopesOf(viewOf({ series: seriesOf() }))).toEqual([
      "booking",
      "series",
    ]);
    expect(scopesOf(viewOf({ series: NOT_OFFERED }))).toEqual(["booking"]);
    expect(scopesOf(viewOf({ series: null }))).toEqual(["booking"]);
  });

  it("offers the series alone where this date cannot be cancelled", () => {
    expect(scopesOf(blockedViewOf("ended", { series: seriesOf() }))).toEqual([
      "series",
    ]);
  });

  it("offers nothing where neither can be", () => {
    expect(scopesOf(blockedViewOf("ended"))).toEqual([]);
    expect(
      scopesOf(blockedViewOf("ended", { series: NOT_OFFERED })),
    ).toEqual([]);
  });
});

describe("cancellationChoiceOf", () => {
  const choiceOf = (answer, scope) =>
    cancellationChoiceOf(readCancellationView(answer), scope);
  // The date open and paid, the rest of the series neither: no real answer,
  // but it shows which of the two each figure is read from.
  const APART = viewOf({
    openRequest: true,
    series: seriesOf({ paid: false }),
  });

  it("follows the choice between this date and the series", () => {
    expect(choiceOf(APART, "booking")).toEqual({
      scope: "booking",
      covers: "date",
      dates: [],
      paid: true,
      refundPreview: REFUND_PREVIEW,
      openRequest: true,
      sentScope: "booking",
    });
    expect(choiceOf(APART, "series")).toEqual({
      scope: "series",
      covers: "series",
      dates: DATES,
      paid: false,
      refundPreview: SERIES_REFUND,
      openRequest: false,
      sentScope: "series",
    });
  });

  it("is the booking alone, sent as before, without an offer", () => {
    expect(choiceOf(viewOf(), "series")).toMatchObject({
      scope: "booking",
      covers: "booking",
      paid: true,
      sentScope: undefined,
    });
    // A request for one date of a series leaves the other dates alone, even
    // where there is no choice.
    expect(choiceOf(viewOf({ series: NOT_OFFERED }), "series")).toMatchObject({
      scope: "booking",
      covers: "date",
      sentScope: undefined,
    });
  });

  it("is the series where only that is left", () => {
    expect(
      choiceOf(blockedViewOf("cancelled", { series: seriesOf() }), "booking"),
    ).toMatchObject({ scope: "series", dates: DATES, sentScope: "series" });
  });
});

describe("resolveCancellationRequestFailure", () => {
  it("names a link that does not count", () => {
    expect(
      resolveCancellationRequestFailure(bffError(404, "booking_not_found")),
    ).toEqual({ kind: CANCELLATION_REQUEST_FAILURE.INVALID_LINK });
  });

  it.each([
    [403, "booking_user_cancellation_disabled", "policy"],
    [409, "booking_ended", "ended"],
    [409, "invalid_transition", null],
  ])("names a booking that cannot be cancelled: %i %s", (status, code, reason) => {
    expect(resolveCancellationRequestFailure(bffError(status, code))).toEqual({
      kind: CANCELLATION_REQUEST_FAILURE.BLOCKED,
      reason,
    });
  });

  it.each(["series_not_cancellable", "invalid_transition"])(
    "names a series that changed since the page loaded: 409 %s",
    (code) => {
      expect(
        resolveCancellationRequestFailure(bffError(409, code), {
          scope: "series",
        }),
      ).toEqual({ kind: CANCELLATION_REQUEST_FAILURE.SERIES_CHANGED });
    },
  );

  it("names a link and a field alike for a series", () => {
    const kindOf = (...refusal) =>
      resolveCancellationRequestFailure(bffError(...refusal), {
        scope: "series",
      }).kind;

    expect(kindOf(404, "booking_not_found")).toBe("invalidLink");
    expect(kindOf(400, "iban_invalid")).toBe("field");
  });

  it.each([
    ["reason_required", "reason", "booking.cancellation.reasonRequired"],
    ["iban_invalid", "iban", "booking.cancellation.ibanInvalid"],
    ["bic_invalid", "bic", "booking.cancellation.bicInvalid"],
  ])("puts 400 %s at its field", (code, field, messageKey) => {
    expect(resolveCancellationRequestFailure(bffError(400, code))).toEqual({
      kind: CANCELLATION_REQUEST_FAILURE.FIELD,
      field,
      messageKey,
    });
  });

  it.each([
    ["a 500 with plain text", { statusCode: 500, data: { data: "Could not" } }],
    ["a 502", bffError(502)],
    ["another 400", bffError(400, "validation_failed")],
    ["a 403 without the policy's code", bffError(403)],
    ["a network failure", new Error("fetch failed")],
    ["nothing", undefined],
  ])("names nothing for %s, so the form stays", (_, error) => {
    expect(resolveCancellationRequestFailure(error)).toBeNull();
  });
});

describe("standingRefusalOf", () => {
  const BLOCKED = { kind: "blocked", reason: null };

  it("drops the refusal where the view read again can be cancelled", () => {
    expect(standingRefusalOf(BLOCKED, { cancellable: true })).toBeNull();
  });

  it.each([
    ["names the booking as blocked", { cancellable: false }],
    ["did not load", null],
  ])("keeps it where the view %s", (_, view) => {
    expect(standingRefusalOf(BLOCKED, view)).toBe(BLOCKED);
  });

  it("leaves what is left of a changed series to the view", () => {
    const failure = { kind: "seriesChanged" };
    expect(standingRefusalOf(failure, { cancellable: false })).toBeNull();
    expect(standingRefusalOf(failure, null)).toBeNull();
  });

  it("keeps a link that does not count", () => {
    const failure = { kind: "invalidLink" };
    expect(standingRefusalOf(failure, { cancellable: true })).toBe(failure);
  });
});

describe("blockedTextsOf", () => {
  const textAt = (messages, key) =>
    key.split(".").reduce((node, part) => node?.[part], messages);

  it.each(["cancelled", "rejected", "withdrawn", "ended", "policy", null])(
    "has texts of its own for %s, in both languages",
    (reason) => {
      const { titleKey, textKey } = blockedTextsOf(reason);
      for (const messages of [de, en]) {
        expect(textAt(messages, titleKey)).toBeTypeOf("string");
        expect(textAt(messages, textKey)).toBeTypeOf("string");
      }
    },
  );

  it("says exactly what stands in the way", () => {
    const titleOf = (reason) => textAt(de, blockedTextsOf(reason).titleKey);

    expect(titleOf("cancelled")).toBe("Diese Buchung ist bereits storniert");
    expect(titleOf("rejected")).toBe("Diese Buchungsanfrage wurde abgelehnt");
    expect(titleOf("withdrawn")).toBe("Diese Buchung wurde widerrufen");
    expect(titleOf("ended")).toBe("Diese Buchung ist vorbei");
    expect(titleOf("policy")).toBe("Stornierung hier nicht möglich");
  });
});
