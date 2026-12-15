import { describe, expect, it } from "vitest";

import {
  isCancellationDone,
  readCancellationConfirmation,
  resolveCancellationConfirmationFailure,
} from "~/utils/bookingCancellationConfirmation.js";

// The page „Stornierung bestätigen“ of the link in the second mail: the
// backend's preview of the cancellation request, its answer to the
// confirmation and its refusals, as the page reads them.

const REFUND = {
  originalAmountEur: 40,
  refundAmountEur: 10,
  cancellationFeeEur: 30,
  suggestedRefundPercentage: 25,
  appliedRefundPercentage: 25,
  hoursBeforeStart: 60,
  appliedTierHours: 0,
  timeBeforeStart: { days: 2, hours: 12 },
};
const NO_REFUND = Object.fromEntries(
  Object.keys(REFUND).map((field) => [field, null]),
);

const BOOKING = {
  id: "JQDK-AUYG",
  tenantId: "stadthalle",
  title: "Großer Saal",
  bookableTitles: ["Großer Saal"],
  timeBegin: 1782032400000,
  timeEnd: 1782046800000,
};

const entryOf = (overrides = {}) => ({
  ...BOOKING,
  status: "confirmed",
  paid: true,
  cancellable: true,
  blockedReason: null,
  refundPreview: { bookingId: BOOKING.id, ...REFUND },
  ...overrides,
});
const blockedEntryOf = (blockedReason, overrides = {}) =>
  entryOf({
    cancellable: false,
    blockedReason,
    refundPreview: null,
    ...overrides,
  });

const previewOf = (overrides = {}) => ({
  bookingId: BOOKING.id,
  ...REFUND,
  tenantName: "Stadt Musterhausen",
  paid: true,
  cancellable: true,
  bookings: [entryOf()],
  ...overrides,
});
const blockedPreviewOf = (...entries) =>
  previewOf({ ...NO_REFUND, cancellable: false, bookings: entries });

/** A refused BFF request as `useApiClient` hands it on. */
function bffError(statusCode, code) {
  return { statusCode, data: { data: code ? { code } : {} } };
}

describe("readCancellationConfirmation", () => {
  it("reads the booking and the refund of now", () => {
    const view = readCancellationConfirmation(previewOf());

    expect(view).toMatchObject({
      tenantName: "Stadt Musterhausen",
      paid: true,
      cancellable: true,
      blockedReason: null,
      refundPreview: REFUND,
    });
    expect(view.bookings).toEqual([BOOKING]);
  });

  it("takes the refund from the top, over every booking", () => {
    const second = entryOf({ id: "B-2" });
    const view = readCancellationConfirmation(
      previewOf({
        originalAmountEur: 80,
        refundAmountEur: 20,
        cancellationFeeEur: 60,
        bookings: [entryOf(), second],
      }),
    );

    expect(view.bookings.map(({ id }) => id)).toEqual(["JQDK-AUYG", "B-2"]);
    expect(view.refundPreview).toMatchObject({
      originalAmountEur: 80,
      refundAmountEur: 20,
      cancellationFeeEur: 60,
    });
  });

  it("reads an unpaid and a free booking", () => {
    expect(
      readCancellationConfirmation(previewOf({ paid: false })).paid,
    ).toBe(false);
    expect(
      readCancellationConfirmation(
        previewOf({
          paid: false,
          originalAmountEur: 0,
          refundAmountEur: 0,
          cancellationFeeEur: 0,
        }),
      ).refundPreview.originalAmountEur,
    ).toBe(0);
  });

  it.each(["ended", "policy", "cancelled", "rejected", "withdrawn"])(
    "names why nothing can be cancelled any more: %s",
    (reason) => {
      const view = readCancellationConfirmation(
        blockedPreviewOf(blockedEntryOf(reason)),
      );

      expect(view).toMatchObject({
        cancellable: false,
        blockedReason: reason,
        refundPreview: null,
      });
      expect(view.bookings).toEqual([BOOKING]);
    },
  );

  it("names no reason it does not know or that the bookings do not share", () => {
    const reasonOf = (...entries) =>
      readCancellationConfirmation(blockedPreviewOf(...entries)).blockedReason;

    expect(reasonOf(blockedEntryOf("replaced"))).toBeNull();
    expect(
      reasonOf(blockedEntryOf("ended"), blockedEntryOf("cancelled")),
    ).toBeNull();
    expect(reasonOf(blockedEntryOf("ended"), blockedEntryOf("ended"))).toBe(
      "ended",
    );
  });

  it("follows the top for what can be cancelled, not one booking", () => {
    const view = readCancellationConfirmation(
      previewOf({ bookings: [blockedEntryOf("ended"), entryOf({ id: "B-2" })] }),
    );

    expect(view.cancellable).toBe(true);
  });

  it("takes nothing for cancellable unsaid", () => {
    expect(
      readCancellationConfirmation({ bookings: [{ id: "B-1" }] }),
    ).toMatchObject({
      tenantName: "",
      paid: false,
      cancellable: false,
      blockedReason: null,
      refundPreview: null,
    });
  });

  it.each([null, undefined, "", {}, { bookings: [] }, { bookings: [null, {}] }])(
    "answers null without a booking (%o)",
    (answer) => {
      expect(readCancellationConfirmation(answer)).toBeNull();
    },
  );
});

describe("isCancellationDone", () => {
  const answerOf = (...outcomes) => ({
    bookings: outcomes.map((outcome) => ({ ...BOOKING, outcome })),
  });

  it("reads the bookings, not the 200 alone", () => {
    expect(isCancellationDone(answerOf("cancelled"))).toBe(true);
    expect(isCancellationDone(answerOf("cancelled", "cancelled"))).toBe(true);
    expect(isCancellationDone(answerOf("cancelled", "failed"))).toBe(false);
    expect(isCancellationDone(answerOf("failed"))).toBe(false);
  });

  it.each([null, undefined, "", {}, { bookings: [] }])(
    "takes nothing for cancelled unsaid (%o)",
    (answer) => {
      expect(isCancellationDone(answer)).toBe(false);
    },
  );
});

describe("resolveCancellationConfirmationFailure", () => {
  it.each([
    [404, "booking_hook_not_found"],
    [409, "cancellation_request_changed"],
  ])("names a link that no longer counts: %i %s", (status, code) => {
    expect(
      resolveCancellationConfirmationFailure(bffError(status, code)),
    ).toEqual({ kind: "invalidLink" });
  });

  it.each([
    [409, "booking_ended", "ended"],
    [403, "booking_user_cancellation_disabled", "policy"],
    [409, "invalid_transition", null],
  ])("names a booking no longer to cancel: %i %s", (status, code, reason) => {
    expect(
      resolveCancellationConfirmationFailure(bffError(status, code)),
    ).toEqual({ kind: "blocked", reason });
  });

  it.each([
    ["a 500 with plain text", { statusCode: 500, data: { data: "Could not" } }],
    ["a 502", bffError(502)],
    ["a 429", { statusCode: 429 }],
    ["a network failure", new Error("fetch failed")],
    ["nothing", undefined],
  ])("names nothing for %s, so it can be tried again", (_, error) => {
    expect(resolveCancellationConfirmationFailure(error)).toBeNull();
  });
});
