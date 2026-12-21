import { describe, expect, it } from "vitest";

import {
  mostUrgentProofFieldOf,
  proofAnchorId,
  proofPageLink,
  proofTargetOf,
  acceptOf,
  checkoutUploadFieldsOf,
  checkoutUploadFieldsOfBookables,
  checkoutUploadParts,
  checkoutUploadRefusalOf,
  customerUploadErrorKey,
  customerUploadErrorOf,
  customerUploadFieldView,
  daysLeft,
  formatOfFile,
  hasCheckoutUploads,
  hasPendingProofs,
  linkRefusalOf,
  missingCheckoutUploads,
  missingProofsBannerOf,
  missingProofsChipOf,
  missingProofsOf,
  pendingProofFieldsOf,
  seriesDraftDatesOf,
  seriesProofFieldsOf,
  seriesSubmissionsOf,
  seriesRequestsOf,
  missingProofBookingsOf,
  precheckCheckoutUpload,
  precheckCustomerUpload,
  customerUploadTargetsOf,
  defaultGroupAttempts,
  groupCheckoutUploadParts,
  groupFilesAt,
  groupUploadKey,
  missingGroupCheckoutUploads,
  precheckGroupCheckoutUpload,
  openReleaseFieldsOf,
  releaseProofsHintOf,
  releaseUploadFieldsOf,
  waitsForRelease,
} from "~/utils/customerUploads.js";

/**
 * Customer uploads as the storefront shows them:
 * the state of each upload field read off the backend's
 * `customerUploadState`, the check before a file is sent, and the page
 * „Nachweise einreichen“ by tenant and booking.
 */

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2027, 5, 1, 12);
const MB = 1024 * 1024;

const field = (overrides = {}) => ({
  fieldId: "f1",
  label: "Vereinsausweis",
  hint: "",
  consentText: "",
  required: true,
  category: "normal",
  maxFiles: 2,
  formats: ["pdf", "jpeg"],
  maxFileSizeMb: 5,
  deadline: NOW + 10 * DAY,
  pastDeadline: false,
  state: "open",
  remainingFiles: 2,
  uploads: [],
  ...overrides,
});

const upload = (status, reviewedAt = null, reason = "") => ({
  mediaId: `m-${status}-${reviewedAt}`,
  originalFileName: "ausweis.pdf",
  size: 1000,
  mimeType: "application/pdf",
  uploadedAt: 1,
  review: { status, reason, reviewedAt },
});

const file = (name, type, size = 1000) => ({ name, type, size });

describe("customerUploadFieldView", () => {
  it("shows an open field neutral, and as a warning from 3 days before its deadline", () => {
    const open = customerUploadFieldView(field(), NOW);
    expect(open).toMatchObject({
      color: "neutral",
      labelKey: "customerUploads.state.open",
      labelParams: { days: 10 },
      canUpload: true,
      canChange: false,
      lateHint: false,
    });

    const soon = customerUploadFieldView(
      field({ deadline: NOW + 3 * DAY }),
      NOW,
    );
    expect(soon.color).toBe("warning");
  });

  it("names an open field without deadline without one", () => {
    expect(
      customerUploadFieldView(field({ deadline: null }), NOW).labelKey,
    ).toBe("customerUploads.state.openWithoutDeadline");
  });

  it("names an open field due before the release by that, without a deadline", () => {
    const view = customerUploadFieldView(
      field({ timing: "beforeRelease", deadline: null }),
      NOW,
    );
    expect(view.labelKey).toBe("customerUploads.state.openBeforeRelease");
    expect(view.color).toBe("neutral");
  });

  it("lets a submitted field be changed, and take more files while there is room", () => {
    const submitted = customerUploadFieldView(
      field({
        state: "submitted",
        remainingFiles: 1,
        uploads: [upload("submitted")],
      }),
      NOW,
    );
    expect(submitted).toMatchObject({
      color: "info",
      labelKey: "customerUploads.state.submitted",
      canChange: true,
      canUpload: true,
    });

    const full = customerUploadFieldView(
      field({ state: "submitted", remainingFiles: 0 }),
      NOW,
    );
    expect(full.canUpload).toBe(false);
  });

  it("shows the reason of the latest rejection, and the late hint past the deadline", () => {
    const rejected = customerUploadFieldView(
      field({
        state: "rejected",
        pastDeadline: true,
        uploads: [
          upload("rejected", 1, "unleserlich"),
          upload("rejected", 2, "abgelaufen"),
        ],
      }),
      NOW,
    );
    expect(rejected).toMatchObject({
      color: "error",
      labelKey: "customerUploads.state.rejected",
      reason: "abgelaufen",
      canUpload: true,
      lateHint: true,
    });
  });

  it("names the reason of the open reopen, and „Erneut anfordern“ as such", () => {
    const requested = customerUploadFieldView(
      field({
        state: "rejected",
        reopen: { kind: "requestedAgain", reason: "Rückseite fehlt", at: 3 },
        uploads: [upload("accepted", 1)],
      }),
      NOW,
    );
    expect(requested).toMatchObject({
      color: "error",
      labelKey: "customerUploads.state.requestedAgain",
      reason: "Rückseite fehlt",
      reasonKey: "customerUploads.requestAgainReason",
      canUpload: true,
    });

    const rejected = customerUploadFieldView(
      field({
        state: "rejected",
        reopen: { kind: "rejected", reason: "unleserlich", at: 2 },
        uploads: [upload("rejected", 2, "unleserlich")],
      }),
      NOW,
    );
    expect(rejected).toMatchObject({
      labelKey: "customerUploads.state.rejected",
      reason: "unleserlich",
      reasonKey: "customerUploads.rejectionReason",
    });
  });

  it("keeps an overdue field open for uploads, with the late hint", () => {
    expect(
      customerUploadFieldView(field({ state: "overdue" }), NOW),
    ).toMatchObject({
      color: "error",
      labelKey: "customerUploads.state.overdue",
      canUpload: true,
      lateHint: true,
    });
  });

  it("shows a checked field with the date of its acceptance and takes nothing more", () => {
    const fulfilled = customerUploadFieldView(
      field({ state: "fulfilled", uploads: [upload("accepted", 1234)] }),
      NOW,
    );
    expect(fulfilled).toMatchObject({
      color: "success",
      labelKey: "customerUploads.state.fulfilledKept",
      labelParams: { reviewedAt: 1234 },
      canUpload: false,
    });
  });

  it("says the file is deleted only where the check deleted it", () => {
    const accepted = upload("accepted", 1234);
    accepted.review.fileDeleted = true;
    expect(
      customerUploadFieldView(
        field({ state: "fulfilled", uploads: [accepted] }),
        NOW,
      ),
    ).toMatchObject({
      labelKey: "customerUploads.state.fulfilled",
      labelParams: { reviewedAt: 1234 },
    });
  });
});

describe("precheckCustomerUpload", () => {
  it("lets a file within size, number and formats go", () => {
    expect(
      precheckCustomerUpload(file("a.pdf", "application/pdf"), field()),
    ).toBe(null);
    expect(precheckCustomerUpload(file("a.JPG", ""), field())).toBe(null);
  });

  it("refuses with the backend's codes, in its order", () => {
    expect(
      precheckCustomerUpload(file("a.pdf", "application/pdf", 6 * MB), field()),
    ).toEqual({
      code: "customer_upload_too_large",
      params: { maxFileSizeMb: 5 },
    });
    expect(
      precheckCustomerUpload(
        file("a.png", "image/png", 6 * MB),
        field({ remainingFiles: 0 }),
      ).code,
    ).toBe("customer_upload_too_large");
    expect(
      precheckCustomerUpload(
        file("a.png", "image/png"),
        field({ remainingFiles: 0 }),
      ),
    ).toEqual({ code: "customer_upload_field_full", params: { maxFiles: 2 } });
    expect(precheckCustomerUpload(file("a.png", "image/png"), field())).toEqual(
      {
        code: "customer_upload_format_not_allowed",
        params: { formats: ["pdf", "jpeg"] },
      },
    );
  });

  it("does not count a replacement against the number", () => {
    expect(
      precheckCustomerUpload(
        file("a.pdf", "application/pdf"),
        field({ remainingFiles: 0 }),
        { replacing: true },
      ),
    ).toBe(null);
  });
});

describe("formats", () => {
  it("reads the format of a file by its type, by its extension without one", () => {
    expect(formatOfFile(file("x.bin", "application/pdf"))).toBe("pdf");
    expect(formatOfFile(file("scan.jpeg", ""))).toBe("jpeg");
    expect(formatOfFile(file("scan.png", "image/png"))).toBe("png");
    expect(formatOfFile(file("scan.gif", "image/gif"))).toBe(null);
  });

  it("builds the accept attribute of the file input", () => {
    expect(acceptOf(["pdf", "png"])).toBe(
      "application/pdf,.pdf,image/png,.png",
    );
  });

  it("counts whole days left, never below 0", () => {
    expect(daysLeft(NOW + 1.5 * DAY, NOW)).toBe(2);
    expect(daysLeft(NOW - DAY, NOW)).toBe(0);
    expect(daysLeft(null, NOW)).toBe(null);
  });
});

describe("the fields of a booking on the page", () => {
  const booking = (fields) => ({
    id: "B",
    customerUploadState: { state: "missing", fields },
  });

  it("shows every field not checked yet", () => {
    expect(
      pendingProofFieldsOf(
        booking([
          field({ fieldId: "done", state: "fulfilled" }),
          field({ fieldId: "open" }),
          field({ fieldId: "sub", state: "submitted" }),
        ]),
      ).map((f) => f.fieldId),
    ).toEqual(["open", "sub"]);
    expect(pendingProofFieldsOf({ id: "B" })).toEqual([]);
  });

  it("tells whether a booking has something for the page", () => {
    expect(hasPendingProofs(booking([field()]))).toBe(true);
    expect(hasPendingProofs(booking([field({ state: "fulfilled" })]))).toBe(
      false,
    );
    expect(hasPendingProofs({ id: "B" })).toBe(false);
  });
});

describe("the page of a guest's series", () => {
  const member = (id, timeBegin, fields) => ({
    id,
    timeBegin,
    customerUploadState: { state: "missing", fields },
  });
  const pdf = file("vertrag.pdf", "application/pdf");

  it("shows each field once with every date, numbered by begin, a checked one left out", () => {
    const entries = seriesProofFieldsOf([
      member("B2", 200, [
        field({ state: "submitted" }),
        field({ fieldId: "f2", state: "fulfilled" }),
      ]),
      member("B1", 100, [
        field({ state: "fulfilled" }),
        field({ fieldId: "f2", state: "fulfilled" }),
      ]),
    ]);

    expect(entries.map((entry) => entry.fieldId)).toEqual(["f1"]);
    expect(
      entries[0].dates.map(({ booking, number }) => [booking.id, number]),
    ).toEqual([
      ["B1", 1],
      ["B2", 2],
    ]);
    // The field of its first date not checked.
    expect(entries[0].field.state).toBe("submitted");
  });

  it("offers the dates that take a file, the ones waiting for it preset", () => {
    const [entry] = seriesProofFieldsOf([
      member("B1", 100, [field()]),
      member("B2", 200, [field({ state: "submitted", remainingFiles: 1 })]),
      member("B3", 300, [field({ state: "fulfilled" })]),
      member("B4", 400, [field({ state: "rejected" })]),
    ]);

    expect(seriesDraftDatesOf(entry, pdf)).toEqual([
      { bookingId: "B1", fieldId: "f1", preset: true },
      { bookingId: "B2", fieldId: "f1", preset: false },
      { bookingId: "B4", fieldId: "f1", preset: true },
    ]);
    expect(seriesDraftDatesOf(entry, file("x.gif", "image/gif"))).toEqual([]);
  });

  it("counts the files chosen at a date already, and presets all where none waits", () => {
    const [entry] = seriesProofFieldsOf([
      member("B1", 100, [field({ state: "submitted", remainingFiles: 1 })]),
      member("B2", 200, [field({ state: "submitted", remainingFiles: 1 })]),
    ]);
    const chosen = [{ fieldId: "f1", alsoFor: [{ bookingId: "B1" }] }];

    expect(seriesDraftDatesOf(entry, pdf, chosen)).toEqual([
      { bookingId: "B2", fieldId: "f1", preset: true },
    ]);
  });

  it("hands the files in by their first date, the others as alsoFor", () => {
    const a = {
      id: 1,
      fieldId: "f1",
      alsoFor: [
        { bookingId: "B1", fieldId: "f1" },
        { bookingId: "B2", fieldId: "f1" },
      ],
    };
    const b = {
      id: 2,
      fieldId: "f2",
      alsoFor: [{ bookingId: "B2", fieldId: "f2" }],
    };
    const c = {
      id: 3,
      fieldId: "f2",
      alsoFor: [{ bookingId: "B1", fieldId: "f2" }],
    };

    expect(seriesSubmissionsOf([a, b, c])).toEqual([
      {
        bookingId: "B1",
        drafts: [
          { ...a, alsoFor: [{ bookingId: "B2", fieldId: "f1" }] },
          { ...c, alsoFor: [] },
        ],
      },
      { bookingId: "B2", drafts: [{ ...b, alsoFor: [] }] },
    ]);
  });

  it("refuses the files of a date that is gone, sending the rest", () => {
    const a = {
      id: 1,
      fieldId: "f1",
      alsoFor: [{ bookingId: "B1", fieldId: "f1" }],
    };
    const b = {
      id: 2,
      fieldId: "f1",
      alsoFor: [
        { bookingId: "B9", fieldId: "f1" },
        { bookingId: "B1", fieldId: "f1" },
      ],
    };
    const B1 = { id: "B1", tenantId: "t1" };

    expect(seriesRequestsOf([a, b], [B1])).toEqual({
      requests: [{ booking: B1, drafts: [{ ...a, alsoFor: [] }] }],
      gone: [
        {
          id: 2,
          refusal: { code: "customer_upload_link_expired", params: {} },
        },
      ],
    });
  });
});

describe("refusals", () => {
  it("maps every code of the backend to a message, the rest to a generic one", () => {
    expect(customerUploadErrorKey("customer_upload_virus_found")).toBe(
      "customerUploads.errors.virus",
    );
    expect(customerUploadErrorKey("customer_upload_scanner_unavailable")).toBe(
      "customerUploads.errors.scanner",
    );
    expect(customerUploadErrorKey("something_else")).toBe(
      "customerUploads.errors.generic",
    );
    expect(customerUploadErrorKey(undefined)).toBe(
      "customerUploads.errors.generic",
    );
  });

  it("reads the code off the error of the API client", () => {
    // `error.data` is the Nitro error; the backend's body is its `data`.
    expect(
      customerUploadErrorOf({
        statusCode: 400,
        data: {
          error: true,
          statusCode: 400,
          data: {
            code: "customer_upload_too_large",
            params: { maxFileSizeMb: 1 },
          },
        },
      }),
    ).toEqual({
      code: "customer_upload_too_large",
      params: { maxFileSizeMb: 1 },
    });
    expect(customerUploadErrorOf({ statusCode: 429, data: {} }).code).toBe(
      "customer_upload_rate_limited",
    );
  });
});

describe("the upload fields of the checkout (ECCdigital/tickets#827)", () => {
  const checkoutField = (overrides = {}) => ({
    id: "f1",
    label: "Vereinsausweis",
    hint: "",
    consentText: "",
    required: true,
    maxFiles: 2,
    formats: ["pdf", "jpeg"],
    maxFileSizeMb: 1,
    ...overrides,
  });
  const pdf = (size = 1000, name = "ausweis.pdf") => ({
    name,
    type: "application/pdf",
    size,
  });

  it("reads the fields off the offer, none where it names none", () => {
    expect(
      checkoutUploadFieldsOf({ checkoutUploadFields: [checkoutField()] }),
    ).toHaveLength(1);
    expect(checkoutUploadFieldsOf({})).toEqual([]);
    expect(checkoutUploadFieldsOf(null)).toEqual([]);
  });

  it("checks size, number and format before a file is taken", () => {
    const f = checkoutField();
    expect(precheckCheckoutUpload(pdf(), f, 0)).toBeNull();
    expect(precheckCheckoutUpload(pdf(2 * MB), f, 0)?.code).toBe(
      "customer_upload_too_large",
    );
    expect(precheckCheckoutUpload(pdf(), f, 2)?.code).toBe(
      "customer_upload_field_full",
    );
    expect(
      precheckCheckoutUpload(
        { name: "a.png", type: "image/png", size: 10 },
        f,
        0,
      )?.code,
    ).toBe("customer_upload_format_not_allowed");
  });

  it("names the required fields without a file", () => {
    const fields = [
      checkoutField(),
      checkoutField({ id: "f2", required: false }),
      checkoutField({ id: "f3" }),
    ];
    expect(
      missingCheckoutUploads(fields, { f1: [pdf()], f3: [] }).map((f) => f.id),
    ).toEqual(["f3"]);
    expect(missingCheckoutUploads(fields, {}).map((f) => f.id)).toEqual([
      "f1",
      "f3",
    ]);
  });

  it("puts the checkout as JSON first, then each file under its field", () => {
    const a = pdf(10, "a.pdf");
    const b = pdf(10, "b.pdf");
    const parts = checkoutUploadParts(
      { mail: "erika@example.test" },
      {
        f1: [a, b],
        f2: [],
      },
    );
    expect(parts).toEqual([
      ["checkout", JSON.stringify({ mail: "erika@example.test" })],
      ["customerUpload:f1", a],
      ["customerUpload:f1", b],
    ]);
    expect(hasCheckoutUploads({ f1: [a] })).toBe(true);
    expect(hasCheckoutUploads({ f1: [] })).toBe(false);
    expect(hasCheckoutUploads(undefined)).toBe(false);
  });

  it("reads a refused customer upload off the checkout's answer", () => {
    expect(
      checkoutUploadRefusalOf({
        reason: "checkout.customer_upload_refused",
        params: { code: "customer_upload_virus_found", fieldId: "f1" },
      }),
    ).toEqual({
      code: "customer_upload_virus_found",
      params: { code: "customer_upload_virus_found", fieldId: "f1" },
    });
    expect(
      checkoutUploadRefusalOf({
        reason: "checkout.customer_upload_required",
        params: { code: "customer_upload_required_missing", fieldIds: ["f1"] },
      })?.code,
    ).toBe("customer_upload_required_missing");
    // The storefront's own refusal before the backend.
    expect(
      checkoutUploadRefusalOf({
        code: "customer_upload_booking_limit",
        params: { maxTotalSizeMb: 100 },
      })?.code,
    ).toBe("customer_upload_booking_limit");
    expect(
      checkoutUploadRefusalOf({ reason: "checkout.event_full", params: {} }),
    ).toBeNull();
    expect(checkoutUploadRefusalOf(null)).toBeNull();
  });

  it("has a message for a missing required field", () => {
    expect(customerUploadErrorKey("customer_upload_required_missing")).toBe(
      "customerUploads.errors.requiredMissing",
    );
  });
});

describe("the proof a mail opens the page at (ECCdigital/tickets#826)", () => {
  it("reads booking and field off the query", () => {
    expect(proofTargetOf({ booking: "B1", field: "f1" })).toEqual({
      bookingId: "B1",
      fieldId: "f1",
    });
    expect(proofTargetOf({ booking: ["B1", "B2"] })).toEqual({
      bookingId: "B1",
      fieldId: null,
    });
    expect(proofTargetOf({ field: "f1" })).toBe(null);
    expect(proofTargetOf({})).toBe(null);
    expect(proofTargetOf(undefined)).toBe(null);
  });

  it("names a booking's section and its fields by safe ids", () => {
    expect(proofAnchorId("B1")).toBe("proof-B1");
    expect(proofAnchorId("B1", "test824-ausweis")).toBe(
      "proof-B1-test824-ausweis",
    );
    expect(proofAnchorId("B 1", "a/b")).toBe("proof-B_1-a_b");
  });
});

describe("the way to a proof from the card and the details (ECCdigital/tickets#826)", () => {
  const withFields = (...states) => ({
    id: "B1",
    customerUploadState: {
      fields: states.map((state, index) => ({ fieldId: `f${index}`, state })),
    },
  });

  it("opens the page at the booking and the field", () => {
    expect(proofPageLink("B1", "f1")).toEqual({
      path: "/account/proofs",
      query: { booking: "B1", field: "f1" },
    });
    expect(proofPageLink("B1")).toEqual({
      path: "/account/proofs",
      query: { booking: "B1" },
    });
  });

  it("leads the card to the most urgent field: rejected, overdue, open, submitted", () => {
    expect(
      mostUrgentProofFieldOf(
        withFields("submitted", "open", "overdue", "rejected"),
      ),
    ).toBe("f3");
    expect(mostUrgentProofFieldOf(withFields("open", "overdue"))).toBe("f1");
    expect(mostUrgentProofFieldOf(withFields("fulfilled", "submitted"))).toBe(
      "f1",
    );
    expect(mostUrgentProofFieldOf(withFields("fulfilled"))).toBe(null);
    expect(mostUrgentProofFieldOf({ id: "B1" })).toBe(null);
  });
});

describe("the missing proofs of „Meine Buchungen“ (ECCdigital/tickets#828)", () => {
  /** A booking with the backend's state over its required fields. */
  const bookingWith = (state, fields, overrides = {}) => ({
    id: "B-1",
    customerUploadState: { state, fields },
    ...overrides,
  });

  it("counts every proof still to hand in, required or not, with the next deadline", () => {
    const booking = bookingWith("missing", [
      field({ fieldId: "a", deadline: NOW + 9 * DAY }),
      field({ fieldId: "b", state: "rejected", deadline: NOW + 4 * DAY }),
      field({ fieldId: "c", state: "submitted", deadline: NOW + 1 * DAY }),
      field({ fieldId: "d", state: "fulfilled", deadline: NOW + 1 * DAY }),
      field({ fieldId: "e", required: false, deadline: NOW + 2 * DAY }),
      field({
        fieldId: "f",
        required: false,
        state: "overdue",
        deadline: NOW - DAY,
        pastDeadline: true,
      }),
    ]);

    expect(missingProofsOf(booking)).toEqual({
      count: 4,
      deadline: NOW + 2 * DAY,
      nextDeadline: NOW + 2 * DAY,
      overdue: false,
      beforeRelease: false,
    });
    expect(missingProofsChipOf(booking)).toEqual({
      count: 4,
      deadline: NOW + 2 * DAY,
      color: "warning",
      labelKey: "customerUploads.missingChip.withDeadline",
    });
  });

  it("names a passed deadline only where no other is left", () => {
    const passed = field({
      state: "overdue",
      deadline: NOW - DAY,
      pastDeadline: true,
    });
    expect(missingProofsOf(bookingWith("overdue", [passed])).deadline).toBe(
      NOW - DAY,
    );
    // Due before the release: that, not the passed date.
    expect(
      missingProofsChipOf(
        bookingWith("overdue", [
          passed,
          field({ fieldId: "f2", timing: "beforeRelease", deadline: null }),
        ]),
      ),
    ).toMatchObject({
      count: 2,
      deadline: null,
      color: "error",
      labelKey: "customerUploads.missingChip.beforeRelease",
    });
  });

  it("follows the backend's state of the booking, red once it is overdue", () => {
    const booking = bookingWith("overdue", [
      field({ state: "overdue", deadline: NOW - DAY, pastDeadline: true }),
    ]);

    expect(missingProofsChipOf(booking)).toMatchObject({
      count: 1,
      deadline: NOW - DAY,
      color: "error",
    });
    expect(missingProofsOf(booking).nextDeadline).toBeNull();
  });

  it("says „vor Freigabe“ where a proof due before the release has no deadline", () => {
    const beforeRelease = field({ timing: "beforeRelease", deadline: null });
    expect(
      missingProofsChipOf(bookingWith("missing", [beforeRelease])),
    ).toMatchObject({
      deadline: null,
      labelKey: "customerUploads.missingChip.beforeRelease",
    });
    // A date of another missing proof wins.
    expect(
      missingProofsChipOf(
        bookingWith("missing", [
          beforeRelease,
          field({ fieldId: "f2", deadline: NOW + 2 * DAY }),
        ]),
      ).labelKey,
    ).toBe("customerUploads.missingChip.withDeadline");
  });

  it("names no deadline for a booking without a start", () => {
    const booking = bookingWith("missing", [field({ deadline: null })]);
    expect(missingProofsChipOf(booking)).toMatchObject({
      deadline: null,
      labelKey: "customerUploads.missingChip.withoutDeadline",
    });
  });

  it("shows nothing without a required field missing", () => {
    for (const booking of [
      {},
      { customerUploadState: null },
      bookingWith(null, [field({ required: false })]),
      bookingWith("toReview", [field({ state: "submitted" })]),
      bookingWith("fulfilled", [field({ state: "fulfilled" })]),
    ]) {
      expect(missingProofsOf(booking)).toBeNull();
      expect(missingProofsChipOf(booking)).toBeNull();
    }
    expect(missingProofsBannerOf([])).toBeNull();
    expect(
      missingProofsBannerOf([
        bookingWith("toReview", [field({ state: "submitted" })]),
      ]),
    ).toBeNull();
  });

  it("the banner counts the bookings and names the next deadline not passed", () => {
    const banner = missingProofsBannerOf([
      bookingWith("overdue", [
        field({ state: "overdue", deadline: NOW - DAY, pastDeadline: true }),
      ]),
      bookingWith("missing", [field({ deadline: NOW + 6 * DAY })]),
      bookingWith("missing", [
        field({ deadline: NOW + 3 * DAY }),
        field({ fieldId: "f2", deadline: NOW + 2 * DAY }),
      ]),
      bookingWith("toReview", [field({ state: "submitted" })]),
    ]);

    expect(banner).toEqual({
      bookingCount: 3,
      nextDeadline: NOW + 2 * DAY,
      overdue: true,
      textKey: "customerUploads.missingBanner.nextDeadline",
    });
  });

  it("the banner names no deadline where only passed ones are left", () => {
    expect(
      missingProofsBannerOf([
        bookingWith("overdue", [
          field({ state: "overdue", deadline: NOW - DAY, pastDeadline: true }),
        ]),
      ]),
    ).toEqual({
      bookingCount: 1,
      nextDeadline: null,
      overdue: true,
      textKey: "customerUploads.missingBanner.overdue",
    });
  });

  it("the banner says nothing has passed where no missing proof has a deadline", () => {
    for (const booking of [
      bookingWith("missing", [field({ deadline: null })]),
      bookingWith("missing", [
        field({ timing: "beforeRelease", deadline: null }),
      ]),
    ]) {
      expect(missingProofsBannerOf([booking])).toEqual({
        bookingCount: 1,
        nextDeadline: null,
        overdue: false,
        textKey: "customerUploads.missingBanner.withoutDeadline",
      });
    }
  });

  it("the banner's choice lists overdue bookings first, then by deadline, then by start", () => {
    const list = missingProofBookingsOf([
      bookingWith("missing", [field({ deadline: NOW + 6 * DAY })], {
        id: "later",
        timeBegin: 100,
      }),
      bookingWith("missing", [field({ deadline: null })], {
        id: "noDeadline",
        timeBegin: 50,
      }),
      bookingWith(
        "overdue",
        [field({ state: "overdue", deadline: NOW - DAY, pastDeadline: true })],
        { id: "overdue", timeBegin: 300 },
      ),
      bookingWith("missing", [field({ deadline: NOW + 6 * DAY })], {
        id: "sameDeadlineEarlier",
        timeBegin: 10,
      }),
      bookingWith("toReview", [field({ state: "submitted" })], { id: "done" }),
    ]);

    expect(list.map((entry) => entry.booking.id)).toEqual([
      "overdue",
      "sameDeadlineEarlier",
      "later",
      "noDeadline",
    ]);
    expect(list[0]).toMatchObject({
      count: 1,
      deadline: NOW - DAY,
      overdue: true,
    });
  });
});

describe("linkRefusalOf (ECCdigital/tickets#829)", () => {
  it("tells an expired link from an invalid one and from any other failure", () => {
    expect(linkRefusalOf("customer_upload_link_expired")).toBe("expired");
    expect(linkRefusalOf("customer_upload_link_invalid")).toBe("invalid");
    expect(linkRefusalOf(undefined)).toBe("error");
    expect(linkRefusalOf("booking_not_found")).toBe("error");
  });

  it("names a refusal of the link while uploading", () => {
    expect(customerUploadErrorKey("customer_upload_link_expired")).toBe(
      "customerUploads.errors.linkExpired",
    );
    expect(customerUploadErrorKey("customer_upload_link_invalid")).toBe(
      "customerUploads.errors.linkInvalid",
    );
  });
});

describe("the files of a series checkout (ECCdigital/tickets#833)", () => {
  const card = {
    id: "card",
    label: "Vereinsausweis",
    required: true,
    maxFiles: 1,
    formats: ["pdf"],
    maxFileSizeMb: 1,
  };
  const social = { ...card, id: "social", required: false };
  const pdf = (name = "ausweis.pdf", size = 1024) => ({
    name,
    type: "application/pdf",
    size,
  });
  const upload = (key, fieldId, attempts) => ({
    key,
    fieldId,
    file: pdf(`${key}.pdf`),
    attempts,
  });

  it("gives each new file a key of its own", () => {
    expect(groupUploadKey([])).toBe("file-1");
    expect(groupUploadKey([upload("file-2", "card", [0])])).toBe("file-3");
  });

  it("counts the files of a field at each date", () => {
    const uploads = [upload("a", "card", [0, 1]), upload("b", "social", [1])];
    expect(groupFilesAt(uploads, 1, "card")).toHaveLength(1);
    expect(groupFilesAt(uploads, 2, "card")).toHaveLength(0);
  });

  it("puts a new file at every date with room, for a guest too", () => {
    const uploads = [upload("a", "card", [1])];
    expect(defaultGroupAttempts(card, uploads, 3)).toEqual([0, 2]);
  });

  it("checks size and format first, then the number at each date", () => {
    expect(
      precheckGroupCheckoutUpload(
        pdf("big.pdf", 2 * 1024 * 1024),
        card,
        [0],
        [],
      )?.code,
    ).toBe("customer_upload_too_large");
    expect(
      precheckGroupCheckoutUpload(
        pdf(),
        card,
        [0, 1],
        [upload("a", "card", [1])],
      ),
    ).toEqual({
      code: "customer_upload_field_full",
      params: { maxFiles: 1, attempt: 1 },
    });
    expect(precheckGroupCheckoutUpload(pdf(), card, [], [])?.code).toBe(
      "customer_upload_field_full",
    );
    expect(precheckGroupCheckoutUpload(pdf(), card, [0, 1], [])).toBeNull();
  });

  it("names the required fields still missing at each date", () => {
    expect(
      missingGroupCheckoutUploads(
        [card, social],
        [upload("a", "card", [0, 2])],
        3,
      ),
    ).toEqual([{ attempt: 1, field: card }]);
  });

  it("sends the checkout with the targets of each file, then each file under its key", () => {
    const uploads = [upload("a", "card", [0, 1])];
    expect(customerUploadTargetsOf(uploads)).toEqual({
      a: [
        { attempt: 0, fieldId: "card" },
        { attempt: 1, fieldId: "card" },
      ],
    });
    const parts = groupCheckoutUploadParts({ mail: "x" }, uploads);
    expect(JSON.parse(parts[0][1])).toEqual({
      mail: "x",
      customerUploadTargets: customerUploadTargetsOf(uploads),
    });
    expect(parts.slice(1).map(([name, file]) => [name, file.name])).toEqual([
      ["customerUpload:a", "a.pdf"],
    ]);
  });

  it("names a refused target of the series", () => {
    expect(customerUploadErrorKey("customer_upload_target_invalid")).toBe(
      "customerUploads.errors.targetInvalid",
    );
  });
});

describe("the upload fields of a checkout with add-ons", () => {
  it("asks for the fields of every offer booked, each field once", () => {
    const card = { id: "card", label: "Vereinsausweis" };
    const briefing = { id: "briefing", label: "Einweisung" };

    expect(
      checkoutUploadFieldsOfBookables([
        { checkoutUploadFields: [card] },
        { checkoutUploadFields: [briefing, card] },
        null,
        {},
      ]),
    ).toEqual([card, briefing]);
    expect(checkoutUploadFieldsOfBookables([])).toEqual([]);
  });
});

describe("the link to „Nachweise einreichen“", () => {
  it("keeps the tenant of the page it is followed from", () => {
    const tenantPath = (path) => `/t/stadt${path}`;

    expect(proofPageLink("B1", "f1", tenantPath)).toEqual({
      path: "/t/stadt/account/proofs",
      query: { booking: "B1", field: "f1" },
    });
    expect(proofPageLink("B1")).toEqual({
      path: "/account/proofs",
      query: { booking: "B1" },
    });
  });
});

describe("the proofs due before the release on „Buchungsstatus“", () => {
  const field = (id, timing, required) => ({ id, label: id, timing, required });

  // As the backend sends them in `releaseUploadFields`: only fields „Vor
  // Freigabe der Buchung“, none while customer uploads are off
  // (ECCdigital/tickets#1764).
  const releaseField = (id, required) => ({ id, label: id, required });

  it("names the fields „Vor Freigabe der Buchung“ the backend sends, required ones first", () => {
    const bookable = {
      releaseUploadFields: [
        releaseField("optional", false),
        releaseField("required", true),
      ],
    };

    expect(releaseUploadFieldsOf(bookable).map(({ id }) => id)).toEqual([
      "required",
      "optional",
    ]);
  });

  it.each([
    ["no bookable", null],
    ["no fields", {}],
    ["an empty list", { releaseUploadFields: [] }],
    ["null", { releaseUploadFields: null }],
    [
      "only the definitions, as an older backend or one with customer uploads off sends them",
      {
        uploadFieldDefinitions: [
          field("a", "beforeRelease", true),
          field("b", "checkout", true),
        ],
      },
    ],
  ])("names none with %s", (_, bookable) => {
    expect(releaseUploadFieldsOf(bookable)).toEqual([]);
  });

  const waiting = { id: "B1", statusKey: "status.awaiting_approval" };
  const confirmed = { id: "B2", statusKey: "status.confirmed_without_payment" };
  const bookable = { releaseUploadFields: [releaseField("f", true)] };

  it("counts a booking waiting for the release, not one the backend did not find", () => {
    expect(waitsForRelease(waiting)).toBe(true);
    expect(waitsForRelease(confirmed)).toBe(false);
    expect(waitsForRelease({ ...waiting, success: false })).toBe(false);
  });

  describe("for a guest", () => {
    it("names the bookable's fields without a button while one booking waits", () => {
      expect(
        releaseProofsHintOf({ rows: [confirmed, waiting], bookable }),
      ).toEqual({ fields: releaseUploadFieldsOf(bookable), bookingId: "" });
    });

    it("shows nothing where no booking waits or no field is due", () => {
      expect(releaseProofsHintOf({ rows: [confirmed], bookable })).toBeNull();
      expect(releaseProofsHintOf({ rows: [waiting], bookable: {} })).toBeNull();
      expect(releaseProofsHintOf()).toBeNull();
    });

    it("shows nothing where the backend sends no fields before the release (ECCdigital/tickets#1764)", () => {
      const withoutReleaseFields = {
        uploadFieldDefinitions: [field("f", "beforeRelease", true)],
      };

      expect(
        releaseProofsHintOf({
          rows: [waiting],
          bookable: withoutReleaseFields,
        }),
      ).toBeNull();
    });

    it("shows nothing for a booking the backend did not find", () => {
      const missing = { ...waiting, success: false };
      expect(releaseProofsHintOf({ rows: [missing], bookable })).toBeNull();
    });
  });

  describe("for the booking person", () => {
    const stateField = (
      fieldId,
      state,
      required = true,
      timing = "beforeRelease",
    ) => ({
      fieldId,
      label: fieldId,
      required,
      timing,
      state,
    });
    const own = (id, fields) => ({ id, customerUploadState: { fields } });

    it("names what the booking's state still wants, required first, each once", () => {
      const ownBookings = [
        own("B1", [
          stateField("optional", "open", false),
          stateField("rejected", "rejected"),
          stateField("handedIn", "submitted"),
          stateField("checked", "fulfilled"),
          stateField("atCheckout", "open", true, "checkout"),
        ]),
        own("B3", [
          stateField("addon", "open"),
          stateField("rejected", "open"),
        ]),
      ];
      const rows = [waiting, { ...waiting, id: "B3" }];

      expect(openReleaseFieldsOf(ownBookings).map(({ id }) => id)).toEqual([
        "rejected",
        "addon",
        "optional",
      ]);
      expect(releaseProofsHintOf({ rows, bookable, ownBookings })).toEqual({
        fields: [
          { id: "rejected", label: "rejected", required: true },
          { id: "addon", label: "addon", required: true },
          { id: "optional", label: "optional", required: false },
        ],
        bookingId: "B1",
      });
    });

    it("opens „Nachweise einreichen“ at the booking that wants the first field", () => {
      const ownBookings = [
        own("B1", [stateField("optional", "open", false)]),
        own("B3", [stateField("required", "open")]),
      ];
      const rows = [waiting, { ...waiting, id: "B3" }];

      expect(releaseProofsHintOf({ rows, ownBookings }).bookingId).toBe("B3");
    });

    it("shows nothing once every proof is handed in, or while uploads are off", () => {
      const handedIn = [own("B1", [stateField("f", "submitted")])];
      const off = [own("B1", [])];

      expect(
        releaseProofsHintOf({
          rows: [waiting],
          bookable,
          ownBookings: handedIn,
        }),
      ).toBeNull();
      expect(
        releaseProofsHintOf({ rows: [waiting], bookable, ownBookings: off }),
      ).toBeNull();
    });

    it("treats a booking of someone else as a guest's", () => {
      const ownBookings = [own("other", [stateField("f", "open")])];

      expect(
        releaseProofsHintOf({ rows: [waiting], bookable, ownBookings }),
      ).toEqual({ fields: releaseUploadFieldsOf(bookable), bookingId: "" });
    });

    it("shows nothing while the own bookings load", () => {
      expect(
        releaseProofsHintOf({ rows: [waiting], bookable, ownBookings: null }),
      ).toBeNull();
    });
  });
});
