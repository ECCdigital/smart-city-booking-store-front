import { describe, expect, it } from "vitest";

import {
  isCancellationDone,
  outcomeGroupsOf,
  readCancellationConfirmation,
  readConfirmationOutcome,
  resolveCancellationConfirmationFailure,
  settledOutcomeOf,
} from "~/utils/bookingCancellationConfirmation.js";
import de from "~~/i18n/locales/de.json";
import en from "~~/i18n/locales/en.json";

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

/** How the page reads an entry: the booking, and what it may say about it. */
const readEntryOf = (overrides = {}) => ({
  ...BOOKING,
  cancellable: true,
  blockedReason: null,
  contactHint: "",
  ...overrides,
});

/** A refused BFF request as `useApiClient` hands it on. */
function bffError(statusCode, code) {
  return { statusCode, data: { data: code ? { code } : {} } };
}

describe("readCancellationConfirmation", () => {
  it("reads the booking and the refund of now", () => {
    const view = readCancellationConfirmation(previewOf());

    expect(view).toMatchObject({
      tenantName: "Stadt Musterhausen",
      cancellable: true,
      blockedReason: null,
      refunds: [{ paid: true, several: false, preview: REFUND }],
    });
    expect(view.bookings).toEqual([readEntryOf()]);
  });

  it("reads the tenant's hint where the policy forbids it", () => {
    const view = readCancellationConfirmation(
      blockedPreviewOf(
        blockedEntryOf("policy", {
          contactHint: " Bitte rufen Sie uns an: 0123 456789 ",
        }),
        blockedEntryOf("policy", { id: "B-2", contactHint: null }),
      ),
    );

    expect(view.bookings.map(({ contactHint }) => contactHint)).toEqual([
      "Bitte rufen Sie uns an: 0123 456789",
      "",
    ]);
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
    expect(view.refunds).toMatchObject([
      {
        paid: true,
        several: true,
        preview: {
          originalAmountEur: 80,
          refundAmountEur: 20,
          cancellationFeeEur: 60,
        },
      },
    ]);
  });

  it("reads an unpaid and a free booking", () => {
    expect(
      readCancellationConfirmation(
        previewOf({ paid: false, bookings: [entryOf({ paid: false })] }),
      ).refunds,
    ).toMatchObject([{ paid: false, several: false, preview: REFUND }]);
    expect(
      readCancellationConfirmation(
        previewOf({
          paid: false,
          originalAmountEur: 0,
          refundAmountEur: 0,
          cancellationFeeEur: 0,
          bookings: [
            entryOf({
              paid: false,
              refundPreview: {
                ...REFUND,
                originalAmountEur: 0,
                refundAmountEur: 0,
                cancellationFeeEur: 0,
              },
            }),
          ],
        }),
      ).refunds[0].preview.originalAmountEur,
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
        refunds: [],
      });
      expect(view.bookings).toEqual([
        readEntryOf({ cancellable: false, blockedReason: reason }),
      ]);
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
      cancellable: false,
      blockedReason: null,
      refunds: [],
      receiptIds: [],
    });
  });

  it.each([null, undefined, "", {}, { bookings: [] }, { bookings: [null, {}] }])(
    "answers null without a booking (%o)",
    (answer) => {
      expect(readCancellationConfirmation(answer)).toBeNull();
    },
  );
});

describe("readCancellationConfirmation of a series", () => {
  const HOUR = 60 * 60 * 1000;
  const dateOf = (id, day, overrides = {}) =>
    entryOf({
      id,
      timeBegin: BOOKING.timeBegin + day * 24 * HOUR,
      timeEnd: BOOKING.timeEnd + day * 24 * HOUR,
      refundPreview: { bookingId: id, ...REFUND },
      ...overrides,
    });
  const left = (blockedReason) => ({
    cancellable: false,
    blockedReason,
    refundPreview: null,
  });
  const NO_TIER = {
    suggestedRefundPercentage: null,
    appliedRefundPercentage: null,
    hoursBeforeStart: null,
    appliedTierHours: null,
    timeBeforeStart: null,
  };
  const sums = (originalAmountEur, refundAmountEur, cancellationFeeEur) => ({
    originalAmountEur,
    refundAmountEur,
    cancellationFeeEur,
  });

  it("names every date by time, with the reason where it is left out", () => {
    const view = readCancellationConfirmation(
      previewOf({
        ...sums(80, 20, 60),
        ...NO_TIER,
        bookings: [
          dateOf("B-3", 2, left("replaced")),
          dateOf("B-1", 0),
          dateOf("B-5", 4, left("dropped")),
          dateOf("B-2", 1),
          dateOf("B-4", 3, left("ended")),
          dateOf("B-6", 5, left("moved_away")),
        ],
      }),
    );

    expect(
      view.bookings.map(({ id, cancellable, blockedReason }) => [
        id,
        cancellable,
        blockedReason,
      ]),
    ).toEqual([
      ["B-1", true, null],
      ["B-2", true, null],
      ["B-3", false, "replaced"],
      ["B-4", false, "ended"],
      ["B-5", false, "dropped"],
      ["B-6", false, "unknown"],
    ]);
    expect(view.refunds).toMatchObject([
      { paid: true, several: true, preview: sums(80, 20, 60) },
    ]);
  });

  it("says the refund of the one date left as that of a single booking", () => {
    const view = readCancellationConfirmation(
      previewOf({ bookings: [dateOf("B-1", 0), dateOf("B-2", 1, left("ended"))] }),
    );

    expect(view.refunds).toMatchObject([
      { paid: true, several: false, preview: REFUND },
    ]);
  });

  it("tells paid and unpaid dates apart", () => {
    const view = readCancellationConfirmation(
      previewOf({
        ...sums(80, 20, 60),
        ...NO_TIER,
        unpaidRefundPreview: sums(80, 20, 60),
        bookings: [
          dateOf("B-1", 0),
          dateOf("B-2", 1),
          dateOf("B-3", 2, { paid: false, status: "payment_due" }),
          dateOf("B-4", 3, { paid: false, status: "payment_due" }),
          dateOf("B-5", 4, { ...left("ended"), paid: false }),
        ],
      }),
    );

    expect(view.refunds).toMatchObject([
      { paid: true, several: true, preview: sums(80, 20, 60) },
      { paid: false, several: true, preview: sums(80, 20, 60) },
    ]);
  });

  it("names the tier of a date alone on its side of paid and unpaid", () => {
    const view = readCancellationConfirmation(
      previewOf({
        ...sums(40, 10, 30),
        ...NO_TIER,
        unpaidRefundPreview: sums(40, 10, 30),
        bookings: [
          dateOf("B-1", 0),
          dateOf("B-2", 1, { paid: false, status: "payment_due" }),
        ],
      }),
    );

    expect(view.refunds).toMatchObject([
      { paid: true, several: false, preview: REFUND },
      { paid: false, several: false, preview: REFUND },
    ]);
  });

  it("says that nothing is left", () => {
    expect(
      readCancellationConfirmation(
        blockedPreviewOf(
          dateOf("B-1", 0, left("ended")),
          dateOf("B-2", 1, left("policy")),
        ),
      ),
    ).toMatchObject({ cancellable: false, blockedReason: null, refunds: [] });
  });

  // Which dates get a cancellation receipt: those with a price, but not
  // several still requested, whose one mail has none.
  it.each([
    ["a single booking with a price", [{}], ["B-0"]],
    ["a single request with a price", [{ status: "requested" }], ["B-0"]],
    ["several confirmed dates", [{}, {}], ["B-0", "B-1"]],
    ["several requested dates", [{ status: "requested" }, { status: "requested" }], []],
    ["requested dates and a confirmed one", [{ status: "requested" }, { status: "requested" }, {}], ["B-2"]],
    ["free dates", [{ refundPreview: sums(0, 0, 0) }, { refundPreview: sums(0, 0, 0) }], []],
    ["a date that is left out", [{ refundPreview: sums(0, 0, 0) }, left("ended")], []],
  ])("expects a receipt by the dates left: %s", (_, entries, expected) => {
    const view = readCancellationConfirmation(
      previewOf({
        bookings: entries.map((entry, day) => dateOf(`B-${day}`, day, entry)),
      }),
    );
    expect(view.receiptIds).toEqual(expected);
  });
});

describe("readConfirmationOutcome", () => {
  const answerOf = (...entries) => ({
    bookings: entries.map(([id, outcome, blockedReason = null], index) => ({
      ...BOOKING,
      id,
      timeBegin: BOOKING.timeBegin + index,
      outcome,
      blockedReason,
    })),
  });
  const idsOf = (outcome) =>
    Object.fromEntries(
      Object.entries(outcome).map(([group, bookings]) => [
        group,
        bookings.map(({ id, blockedReason }) => [id, blockedReason]),
      ]),
    );

  it("tells what is cancelled, failed and left out", () => {
    expect(
      idsOf(
        readConfirmationOutcome(
          answerOf(
            ["B-1", "cancelled"],
            ["B-2", "failed"],
            ["B-3", "left_out", "ended"],
            ["B-4", "left_out", "moved_away"],
          ),
        ),
      ),
    ).toEqual({
      cancelled: [["B-1", null]],
      alreadyCancelled: [],
      failed: [["B-2", null]],
      unconfirmed: [],
      leftOut: [
        ["B-3", "ended"],
        ["B-4", "unknown"],
      ],
    });
  });

  it("sets a date cancelled before apart from those this click cancelled", () => {
    expect(
      idsOf(
        readConfirmationOutcome(
          answerOf(["B-1", "left_out", "cancelled"], ["B-2", "cancelled"]),
        ),
      ),
    ).toEqual({
      cancelled: [["B-2", null]],
      alreadyCancelled: [["B-1", "cancelled"]],
      failed: [],
      unconfirmed: [],
      leftOut: [],
    });
  });

  it("counts an outcome it does not know as failed", () => {
    expect(
      idsOf(readConfirmationOutcome(answerOf(["B-1", undefined]))).failed,
    ).toEqual([["B-1", null]]);
  });

  it("is done with the dates left out, but not with a failed one", () => {
    const doneOf = (...entries) =>
      isCancellationDone(readConfirmationOutcome(answerOf(...entries)));

    expect(doneOf(["B-1", "cancelled"])).toBe(true);
    expect(doneOf(["B-1", "cancelled"], ["B-2", "left_out", "ended"])).toBe(
      true,
    );
    expect(doneOf(["B-1", "cancelled"], ["B-2", "failed"])).toBe(false);
    expect(doneOf(["B-1", "failed"])).toBe(false);
    expect(
      doneOf(["B-1", "left_out", "cancelled"], ["B-2", "failed"]),
    ).toBe(false);
    expect(doneOf(["B-1", "left_out", "ended"])).toBe(false);
  });

  it("takes the failed ones for unconfirmed, not for cancelled, where the request is gone by then", () => {
    const settled = settledOutcomeOf(
      readConfirmationOutcome(
        answerOf(
          ["B-1", "failed"],
          ["B-2", "cancelled"],
          ["B-3", "left_out", "ended"],
        ),
      ),
    );

    expect(idsOf(settled)).toEqual({
      cancelled: [["B-2", null]],
      alreadyCancelled: [],
      failed: [],
      unconfirmed: [["B-1", null]],
      leftOut: [["B-3", "ended"]],
    });
    expect(isCancellationDone(settled)).toBe(true);
    expect(
      outcomeGroupsOf(settled).map(({ name, dates }) => [
        name,
        dates.map(({ id, reason }) => [id, reason]),
      ]),
    ).toContainEqual(["unconfirmed", [["B-1", "unconfirmed"]]]);
    for (const { booking } of [de, en]) {
      expect(
        booking.cancellationConfirmation.series.unconfirmed,
      ).toBeTypeOf("string");
    }
  });

  it("lists the dates by what came of them, cancelled before apart", () => {
    const groups = outcomeGroupsOf(
      readConfirmationOutcome(
        answerOf(
          ["B-1", "left_out", "cancelled"],
          ["B-2", "cancelled"],
          ["B-3", "left_out", "ended"],
          ["B-4", "failed"],
        ),
      ),
    );

    expect(
      groups.map(({ name, dates }) => [
        name,
        dates.map(({ id, reason, blockedReason }) => [
          id,
          reason ?? blockedReason,
        ]),
      ]),
    ).toEqual([
      ["cancelled", [["B-2", null]]],
      ["alreadyCancelled", [["B-1", null]]],
      [
        "notCancelled",
        [
          ["B-4", "failed"],
          ["B-3", "ended"],
        ],
      ],
    ]);
    for (const { booking } of [de, en]) {
      for (const { name } of groups) {
        expect(booking.cancellationConfirmation.series[name]).toBeTypeOf(
          "string",
        );
      }
    }
  });

  it("leaves out a group without dates", () => {
    expect(
      outcomeGroupsOf(
        readConfirmationOutcome(answerOf(["B-1", "cancelled"])),
      ).map(({ name }) => name),
    ).toEqual(["cancelled"]);
  });

  it.each([null, undefined, "", {}, { bookings: [] }])(
    "takes nothing for cancelled unsaid (%o)",
    (answer) => {
      const outcome = readConfirmationOutcome(answer);
      expect(outcome).toBeNull();
      expect(isCancellationDone(outcome)).toBe(false);
    },
  );
});

describe("the reasons at a date of a series", () => {
  it.each([
    "cancelled",
    "rejected",
    "withdrawn",
    "ended",
    "policy",
    "replaced",
    "dropped",
    "failed",
    "unconfirmed",
    "unknown",
  ])("has words in both languages for %s", (reason) => {
    for (const { booking } of [de, en]) {
      expect(
        booking.cancellationConfirmation.series.reason[reason],
      ).toBeTypeOf("string");
    }
  });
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

  it("names a series nothing is left of", () => {
    expect(
      resolveCancellationConfirmationFailure(
        bffError(409, "no_date_cancellable"),
        { several: true },
      ),
    ).toEqual({ kind: "blocked", reason: null });
  });

  it.each(["cancellation_request_changed", "invalid_transition"])(
    "lets a series be confirmed again after a change: 409 %s",
    (code) => {
      expect(
        resolveCancellationConfirmationFailure(bffError(409, code), {
          several: true,
        }),
      ).toEqual({ kind: "seriesChanged" });
    },
  );

  it("names a link of a series that no longer counts", () => {
    expect(
      resolveCancellationConfirmationFailure(
        bffError(404, "booking_hook_not_found"),
        { several: true },
      ),
    ).toEqual({ kind: "invalidLink" });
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
