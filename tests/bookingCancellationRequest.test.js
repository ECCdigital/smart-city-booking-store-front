import { describe, expect, it } from "vitest";

import {
  CANCELLATION_REQUEST_FAILURE,
  blockedTextsOf,
  readCancellationView,
  resolveCancellationRequestFailure,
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
    });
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
