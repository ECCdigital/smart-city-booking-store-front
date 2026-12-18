/**
 * Customer uploads (glossary "Kunden-Upload", in the UI "Nachweis") as
 * the storefront shows them. The backend derives
 * the state of each upload field and of the booking and sends it with every
 * booking as `customerUploadState`; these functions only read it - no rule
 * of its own for deadlines.
 *
 * @typedef {Object} CustomerUploadField
 * @property {string} fieldId
 * @property {string} label
 * @property {string} hint
 * @property {string} consentText
 * @property {boolean} required
 * @property {string} category `normal` or `sensitive`
 * @property {number} maxFiles
 * @property {string[]} formats Out of `pdf`, `jpeg`, `png`
 * @property {number} maxFileSizeMb
 * @property {string} timing When the upload is due: `checkout`,
 *   `beforeRelease` (before the tenant releases the booking, no deadline)
 *   or `afterConfirmation`
 * @property {number|null} deadline Epoch milliseconds
 * @property {boolean} pastDeadline
 * @property {string} state One of {@link CUSTOMER_UPLOAD_FIELD_STATE}
 * @property {number} remainingFiles
 * @property {{ kind: string, reason: string, at: number }|null} reopen What
 *   opened the field again and is not answered yet: a rejection
 *   (`rejected`) or „Erneut anfordern“ (`requestedAgain`)
 * @property {Array<{ mediaId: string, originalFileName: string, size: number,
 *   mimeType: string, uploadedAt: number, review: { status: string,
 *   reason: string, reviewedAt: number|null, fileDeleted: boolean,
 *   autoDeleted: boolean } }>} uploads
 */

import { BOOKING_STATUS_I18N } from "./bookingStatus.js";

export const CUSTOMER_UPLOAD_FIELD_STATE = Object.freeze({
  OPEN: "open",
  SUBMITTED: "submitted",
  REJECTED: "rejected",
  OVERDUE: "overdue",
  FULFILLED: "fulfilled",
});

const S = CUSTOMER_UPLOAD_FIELD_STATE;
const DAY = 24 * 60 * 60 * 1000;
const MEGABYTE = 1024 * 1024;
/** From this many days before the deadline an open field stands out. */
export const DEADLINE_WARNING_DAYS = 3;

/** The `timing` of a field due before the tenant releases the booking. */
const UPLOAD_TIMING_BEFORE_RELEASE = "beforeRelease";

const FORMATS = Object.freeze({
  pdf: { mimeTypes: ["application/pdf"], extensions: ["pdf"] },
  jpeg: { mimeTypes: ["image/jpeg"], extensions: ["jpg", "jpeg"] },
  png: { mimeTypes: ["image/png"], extensions: ["png"] },
});

/** The `accept` attribute of a file input for the formats of a field. */
export function acceptOf(formats = []) {
  return formats
    .flatMap((format) => [
      ...(FORMATS[format]?.mimeTypes ?? []),
      ...(FORMATS[format]?.extensions ?? []).map((ext) => `.${ext}`),
    ])
    .join(",");
}

/** The formats of a field as the page names them: `PDF, JPEG`. */
export function formatsLabel(formats = []) {
  return formats.map((format) => format.toUpperCase()).join(", ");
}

/**
 * The format of a chosen file: by its type, by its extension where the
 * browser names no type. The backend decides by the content.
 *
 * @param {{ name?: string, type?: string }} file
 * @returns {string|null}
 */
export function formatOfFile(file) {
  const type = String(file?.type ?? "").toLowerCase();
  const extension = String(file?.name ?? "")
    .toLowerCase()
    .split(".")
    .pop();
  for (const [format, { mimeTypes, extensions }] of Object.entries(FORMATS)) {
    if (type ? mimeTypes.includes(type) : extensions.includes(extension)) {
      return format;
    }
  }
  return null;
}

/**
 * What the page checks before a file is sent, in the backend's order and
 * with its codes: size, number, format.
 *
 * @param {{ name?: string, type?: string, size: number }} file
 * @param {CustomerUploadField} field
 * @param {{ replacing?: boolean }} [options] A replacement takes the place
 *   of a file, so the number does not grow.
 * @returns {{ code: string, params: Object }|null} Null when it may go.
 */
export function precheckCustomerUpload(
  file,
  field,
  { replacing = false } = {},
) {
  if (file.size > field.maxFileSizeMb * MEGABYTE) {
    return {
      code: "customer_upload_too_large",
      params: { maxFileSizeMb: field.maxFileSizeMb },
    };
  }
  if (!replacing && field.remainingFiles <= 0) {
    return {
      code: "customer_upload_field_full",
      params: { maxFiles: field.maxFiles },
    };
  }
  if (!field.formats.includes(formatOfFile(file))) {
    return {
      code: "customer_upload_format_not_allowed",
      params: { formats: field.formats },
    };
  }
  return null;
}

/**
 * The form field of a proof handed in with the button „Nachweise
 * einreichen“: `customerUpload:<fieldId>`, a
 * replacement `customerUpload:<fieldId>:<mediaId>`.
 *
 * @param {{fieldId: string, replacing?: string|null}} draft
 */
export function submissionPartName({ fieldId, replacing = null }) {
  return `${CHECKOUT_FILE_PREFIX}${fieldId}${replacing ? `:${replacing}` : ""}`;
}

/**
 * The chosen proofs in the order the backend reads them: grouped by form
 * field in the order each field first comes, as it groups the files of a
 * request. The backend names a refused file by its position in this order.
 *
 * @template {{fieldId: string, replacing?: string|null}} T
 * @param {T[]} drafts
 * @returns {T[]}
 */
export function submissionOrderOf(drafts = []) {
  const byPart = new Map();
  for (const draft of drafts) {
    const name = submissionPartName(draft);
    if (!byPart.has(name)) byPart.set(name, []);
    byPart.get(name).push(draft);
  }
  return [...byPart.values()].flat();
}

/**
 * The multipart body of every proof of a booking at once: each chosen file
 * under {@link submissionPartName}, in {@link submissionOrderOf}.
 *
 * @param {Array<{fieldId: string, replacing?: string|null, file: File}>} drafts
 * @returns {FormData}
 */
export function submissionFormOf(drafts = []) {
  const form = new FormData();
  const ordered = submissionOrderOf(drafts);
  const alsoFor = submissionAlsoForOf(ordered);
  if (Object.keys(alsoFor).length > 0) {
    form.append("alsoFor", JSON.stringify(alsoFor));
  }
  for (const draft of ordered) {
    form.append(submissionPartName(draft), draft.file, draft.file.name);
  }
  return form;
}

/**
 * The other bookings of the series each new file counts for too,
 * by its position in {@link submissionOrderOf}:
 * the form field `alsoFor` of „Nachweise einreichen“. A replacement counts
 * for its own booking alone.
 *
 * @param {Array<{replacing?: string|null, alsoFor?: Array<{bookingId: string, fieldId: string}>}>} ordered
 * @returns {Record<number, Array<{bookingId: string, fieldId: string}>>}
 */
export function submissionAlsoForOf(ordered = []) {
  const alsoFor = {};
  ordered.forEach((draft, index) => {
    if (draft.replacing || !draft.alsoFor?.length) return;
    alsoFor[index] = draft.alsoFor.map(({ bookingId, fieldId }) => ({
      bookingId,
      fieldId,
    }));
  });
  return alsoFor;
}

/** How many drafts of the page take a place in a field of a booking. */
function claimsAt(drafts, bookingId, fieldId, exceptId) {
  return drafts.filter(
    (draft) =>
      draft.id !== exceptId &&
      ((draft.bookingId === bookingId &&
        draft.fieldId === fieldId &&
        !draft.replacing) ||
        (draft.alsoFor ?? []).some(
          (target) =>
            target.bookingId === bookingId && target.fieldId === fieldId,
        )),
  ).length;
}

/**
 * The other dates of a booking's series a new file can count for too: the
 * same upload field at each of the other bookings, where it has room for a
 * file and is not fulfilled, by their begin; all of them preset. The room
 * left counts the drafts of the page that claim a place there already - a
 * new file at that booking, or one chosen elsewhere for it - but not the
 * draft asked about. With the file, only the fields that take it by size
 * and format. None outside a series.
 *
 * @param {Object} booking The booking the file is chosen at
 * @param {Object[]} bookings The customer's bookings
 * @param {string} fieldId The field the file is chosen for
 * @param {{ name?: string, type?: string, size: number }|null} [file]
 * @param {Array<{ id: number, bookingId: string, fieldId: string, replacing?: string|null, alsoFor?: Array<{ bookingId: string, fieldId: string }> }>} [drafts]
 *   The drafts of the page still to hand in
 * @param {number|null} [exceptId] The draft the options are for
 * @returns {Array<{bookingId: string, fieldId: string, timeBegin: number|null, timeEnd: number|null}>}
 */
export function seriesTargetOptionsOf(
  booking,
  bookings = [],
  fieldId,
  file = null,
  drafts = [],
  exceptId = null,
) {
  const members = new Set(
    booking?.customerUploadState?.group?.bookingIds ?? [],
  );
  members.delete(booking?.id);
  if (members.size === 0) return [];
  return bookings
    .filter((other) => members.has(other.id))
    .sort((a, b) => (a.timeBegin ?? 0) - (b.timeBegin ?? 0))
    .flatMap((other) =>
      customerUploadFieldsOf(other)
        .filter(
          (field) =>
            field.fieldId === fieldId &&
            field.state !== S.FULFILLED &&
            (field.remainingFiles ?? 0) -
              claimsAt(drafts, other.id, field.fieldId, exceptId) >
              0 &&
            (!file || precheckCustomerUpload(file, field) === null),
        )
        .map((field) => ({
          bookingId: other.id,
          fieldId: field.fieldId,
          timeBegin: other.timeBegin ?? null,
          timeEnd: other.timeEnd ?? null,
        })),
    );
}

/**
 * What the answer of „Nachweise einreichen“ means for the files sent: the
 * ids of those stored, and per refused one its id with its refusal.
 *
 * @param {Array<{id: number}>} sent The drafts in {@link submissionOrderOf}
 * @param {Array<{index: number, code: string, params?: Object}>} refused
 * @returns {{storedIds: number[], refusals: Array<{id: number, refusal: {code: string, params: Object}}>}}
 */
export function submissionOutcomeOf(sent = [], refused = []) {
  const refusals = refused
    .filter((entry) => sent[entry.index])
    .map((entry) => ({
      id: sent[entry.index].id,
      refusal: { code: entry.code, params: entry.params ?? {} },
    }));
  const refusedIds = new Set(refusals.map((entry) => entry.id));
  return {
    storedIds: sent
      .map((draft) => draft.id)
      .filter((id) => !refusedIds.has(id)),
    refusals,
  };
}

/**
 * An upload field as the page shows it while files are chosen but not
 * handed in: each new file takes a place of the field, a replacement none.
 *
 * @param {Object} field Of the derived state
 * @param {Array<{fieldId: string, replacing?: string|null}>} drafts Of the
 *   field's booking
 * @returns {Object}
 */
export function fieldWithDrafts(field, drafts = []) {
  const added = drafts.filter(
    (draft) => draft.fieldId === field.fieldId && !draft.replacing,
  ).length;
  if (added === 0) return field;
  return {
    ...field,
    remainingFiles: Math.max(0, (field.remainingFiles ?? 0) - added),
  };
}

/** Whole days until a deadline, never below 0. */
export function daysLeft(deadline, now = Date.now()) {
  if (deadline === null || deadline === undefined) return null;
  return Math.max(0, Math.ceil((deadline - now) / DAY));
}

const lastReviewed = (field, status) =>
  [...field.uploads]
    .filter((upload) => upload.review?.status === status)
    .sort((a, b) => (b.review.reviewedAt ?? 0) - (a.review.reviewedAt ?? 0))[0];

/**
 * How the page shows one upload field: its chip, what the customer may do,
 * and the texts that go with its state.
 *
 * @param {CustomerUploadField} field
 * @param {number} [now]
 * @returns {{ state: string, color: string, labelKey: string,
 *   labelParams: Object, canUpload: boolean, canChange: boolean,
 *   lateHint: boolean, reason: string|null, reasonKey: string|null }}
 */
export function customerUploadFieldView(field, now = Date.now()) {
  const days = daysLeft(field.deadline, now);
  const base = {
    state: field.state,
    labelParams: { deadline: field.deadline, days },
    canUpload: field.remainingFiles > 0,
    canChange: false,
    lateHint: false,
    reason: null,
    reasonKey: null,
  };

  switch (field.state) {
    case S.SUBMITTED:
      return {
        ...base,
        color: "info",
        labelKey: "customerUploads.state.submitted",
        canChange: true,
      };
    case S.REJECTED: {
      // A rejection or „Erneut anfordern“: both
      // ask for a new file, each with its reason.
      const requestedAgain = field.reopen?.kind === "requestedAgain";
      return {
        ...base,
        color: "error",
        labelKey: requestedAgain
          ? "customerUploads.state.requestedAgain"
          : "customerUploads.state.rejected",
        reason:
          field.reopen?.reason ||
          lastReviewed(field, "rejected")?.review.reason ||
          null,
        reasonKey: requestedAgain
          ? "customerUploads.requestAgainReason"
          : "customerUploads.rejectionReason",
        lateHint: field.pastDeadline,
      };
    }
    case S.OVERDUE:
      return {
        ...base,
        color: "error",
        labelKey: "customerUploads.state.overdue",
        lateHint: true,
      };
    case S.FULFILLED: {
      // Only a sensitive file is deleted with its check; a normal one stays.
      const accepted = lastReviewed(field, "accepted");
      return {
        ...base,
        color: "success",
        labelKey: accepted?.review.fileDeleted
          ? "customerUploads.state.fulfilled"
          : "customerUploads.state.fulfilledKept",
        labelParams: { reviewedAt: accepted?.review.reviewedAt ?? null },
        canUpload: false,
      };
    }
    default:
      return {
        ...base,
        color:
          days !== null && days <= DEADLINE_WARNING_DAYS
            ? "warning"
            : "neutral",
        // Due before the release, which has no date: no deadline to name.
        labelKey:
          field.timing === UPLOAD_TIMING_BEFORE_RELEASE
            ? "customerUploads.state.openBeforeRelease"
            : field.deadline === null
              ? "customerUploads.state.openWithoutDeadline"
              : "customerUploads.state.open",
      };
  }
}

/** The upload fields of a booking, as its answer carries them. */
export function customerUploadFieldsOf(booking) {
  return booking?.customerUploadState?.fields ?? [];
}

/** The states of the booking, as the backend derives them over its required fields. */
const BOOKING_PROOF_STATE = Object.freeze({
  OVERDUE: "overdue",
  MISSING: "missing",
});

/** The states of a field that still wants a file from the customer. */
const MISSING_FIELD_STATES = [S.OPEN, S.REJECTED, S.OVERDUE];

const earliest = (deadlines) => {
  const known = deadlines.filter((deadline) => typeof deadline === "number");
  return known.length ? Math.min(...known) : null;
};

/**
 * The proofs of a booking still to hand in, where a required one is
 * missing: read off the backend's state of the booking (`missing` or
 * `overdue`); then every field, required or not, that is open, rejected or
 * overdue counts - no rule of its own for deadlines. Null where nothing
 * required is missing.
 *
 * @param {Object} booking As `GET /api/bookings` answers it
 * @returns {{ count: number, deadline: number|null, overdue: boolean,
 *   nextDeadline: number|null, beforeRelease: boolean }|null} `count` is
 *   the number of those fields, `nextDeadline` their earliest deadline not
 *   passed yet, `beforeRelease` whether one of them is due before the
 *   release, `deadline` the date to name: the next deadline, else none for
 *   one due before the release, else the earliest passed one. `overdue` is
 *   whether the backend counts the booking overdue.
 */
export function missingProofsOf(booking) {
  const state = booking?.customerUploadState?.state;
  if (
    state !== BOOKING_PROOF_STATE.MISSING &&
    state !== BOOKING_PROOF_STATE.OVERDUE
  ) {
    return null;
  }
  const fields = customerUploadFieldsOf(booking).filter((field) =>
    MISSING_FIELD_STATES.includes(field.state),
  );
  if (!fields.some((field) => field.required)) return null;
  const nextDeadline = earliest(
    fields
      .filter((field) => !field.pastDeadline)
      .map((field) => field.deadline),
  );
  const beforeRelease = fields.some(
    (field) => field.timing === UPLOAD_TIMING_BEFORE_RELEASE,
  );
  return {
    count: fields.length,
    deadline:
      nextDeadline ??
      (beforeRelease ? null : earliest(fields.map((field) => field.deadline))),
    nextDeadline,
    overdue: state === BOOKING_PROOF_STATE.OVERDUE,
    beforeRelease,
  };
}

/**
 * The chip „N Nachweise fehlen · bis …“ on the card of „Meine Buchungen“
 * and in the banner's choice: the number of proofs still to hand in and the
 * next deadline, or „vor Freigabe“ ({@link missingProofsOf}), red once the
 * backend counts the booking overdue. Null where nothing required is
 * missing.
 *
 * @param {Object} booking
 * @returns {{ count: number, deadline: number|null, color: string,
 *   labelKey: string }|null}
 */
export function missingProofsChipOf(booking) {
  const missing = missingProofsOf(booking);
  if (!missing) return null;
  return {
    count: missing.count,
    deadline: missing.deadline,
    color: missing.overdue ? "error" : "warning",
    // Without a date, one due before the release says so.
    labelKey:
      missing.deadline !== null
        ? "customerUploads.missingChip.withDeadline"
        : missing.beforeRelease
          ? "customerUploads.missingChip.beforeRelease"
          : "customerUploads.missingChip.withoutDeadline",
  };
}

/**
 * The banner „Für N Buchungen fehlen noch Nachweise“ above „Meine
 * Buchungen“: how many bookings miss a required
 * proof and the next deadline among them not passed yet. Without one, its
 * text says the deadline has passed only where the backend counts a booking
 * overdue; a proof without a deadline (no start, before the release) has
 * none to pass. Null where no booking misses one.
 *
 * @param {Object[]} bookings As `GET /api/bookings` answers them
 * @returns {{ bookingCount: number, nextDeadline: number|null,
 *   overdue: boolean, textKey: string }|null}
 */
export function missingProofsBannerOf(bookings = []) {
  const missing = missingProofBookingsOf(bookings);
  if (missing.length === 0) return null;
  const nextDeadline = earliest(missing.map((entry) => entry.nextDeadline));
  const overdue = missing.some((entry) => entry.overdue);
  return {
    bookingCount: missing.length,
    nextDeadline,
    overdue,
    textKey:
      nextDeadline !== null
        ? "customerUploads.missingBanner.nextDeadline"
        : overdue
          ? "customerUploads.missingBanner.overdue"
          : "customerUploads.missingBanner.withoutDeadline",
  };
}

/**
 * The bookings whose required proofs are still missing, for the dialog of
 * the banner above „Meine Buchungen“: each with {@link missingProofsOf},
 * one the backend counts overdue first, then the earlier deadline it
 * names, then the earlier start; a booking without a deadline last.
 *
 * @param {Object[]} bookings As `GET /api/bookings` answers them
 * @returns {Array<{ booking: Object, count: number, deadline: number|null,
 *   overdue: boolean, nextDeadline: number|null }>}
 */
export function missingProofBookingsOf(bookings = []) {
  const at = (value) => (typeof value === "number" ? value : Infinity);
  return bookings
    .map((booking) => {
      const missing = missingProofsOf(booking);
      return missing ? { booking, ...missing } : null;
    })
    .filter(Boolean)
    .sort(
      (a, b) =>
        Number(b.overdue) - Number(a.overdue) ||
        at(a.deadline) - at(b.deadline) ||
        at(a.booking.timeBegin) - at(b.booking.timeBegin),
    );
}

/**
 * Whether the page „Nachweise einreichen“ has something for a booking: a
 * field that is not checked.
 */
export function hasPendingProofs(booking) {
  return customerUploadFieldsOf(booking).some(
    (field) => field.state !== S.FULFILLED,
  );
}

/**
 * The fields the page „Nachweise einreichen“ shows for a booking: every one
 * that is not checked. A checked field is only in the booking details.
 *
 * @param {Object} booking
 * @returns {CustomerUploadField[]}
 */
export function pendingProofFieldsOf(booking) {
  return customerUploadFieldsOf(booking).filter(
    (field) => field.state !== S.FULFILLED,
  );
}

/*
 * The page „Nachweise einreichen“ of a guest's series: each upload field
 * once for the whole series, with its state at each date, as in the
 * checkout of a series. A chosen file names the dates it counts for; the
 * button hands every file in, one request per first date of a file, the
 * other dates as its `alsoFor`.
 */

/**
 * The upload fields of a series, once each in the order they first come,
 * with every date that has the field: its booking, its own field and its
 * number in the series (by begin). A field checked at every date is left
 * out.
 *
 * @param {Object[]} bookings The bookings of the series' link
 * @returns {Array<{ fieldId: string, field: CustomerUploadField,
 *   dates: Array<{ booking: Object, field: CustomerUploadField,
 *   number: number }> }>} `field` is the field of its first date not checked
 */
export function seriesProofFieldsOf(bookings = []) {
  const ordered = [...bookings].sort(
    (a, b) => (a.timeBegin ?? 0) - (b.timeBegin ?? 0),
  );
  const byField = new Map();
  ordered.forEach((booking, index) => {
    for (const field of customerUploadFieldsOf(booking)) {
      if (!byField.has(field.fieldId)) {
        byField.set(field.fieldId, { fieldId: field.fieldId, dates: [] });
      }
      byField
        .get(field.fieldId)
        .dates.push({ booking, field, number: index + 1 });
    }
  });
  return [...byField.values()]
    .map((entry) => ({
      ...entry,
      field: entry.dates.find((date) => date.field.state !== S.FULFILLED)
        ?.field,
    }))
    .filter((entry) => entry.field);
}

/**
 * The dates a chosen file of a series' field can count for: those whose
 * field is not checked and takes the file by size, format and number, the
 * files chosen there already counted (`drafts`, the other drafts of the
 * page). Preset are the dates still waiting for a file (open, rejected,
 * overdue); where none does, every date that takes it.
 *
 * @param {ReturnType<typeof seriesProofFieldsOf>[number]} entry
 * @param {{ name?: string, type?: string, size: number }} file
 * @param {Array<{ fieldId: string, alsoFor: Array<{ bookingId: string }> }>} [drafts]
 * @returns {Array<{ bookingId: string, fieldId: string, preset: boolean }>}
 */
export function seriesDraftDatesOf(entry, file, drafts = []) {
  const takes = entry.dates.filter(({ booking, field }) => {
    if (field.state === S.FULFILLED) return false;
    const chosenHere = drafts.filter(
      (draft) =>
        draft.fieldId === field.fieldId &&
        (draft.alsoFor ?? []).some((t) => t.bookingId === booking.id),
    );
    return (
      precheckCustomerUpload(file, fieldWithDrafts(field, chosenHere)) === null
    );
  });
  const waiting = (field) => MISSING_FIELD_STATES.includes(field.state);
  const anyWaiting = takes.some(({ field }) => waiting(field));
  return takes.map(({ booking, field }) => ({
    bookingId: booking.id,
    fieldId: field.fieldId,
    preset: !anyWaiting || waiting(field),
  }));
}

/**
 * The requests of „Nachweise einreichen“ on the page of a series: the
 * chosen files by the first date each counts for, each with the other dates
 * as its `alsoFor`. A draft of the page names all its dates in `alsoFor`.
 *
 * @template {{ alsoFor: Array<{ bookingId: string, fieldId: string }> }} T
 * @param {T[]} drafts
 * @returns {Array<{ bookingId: string, drafts: T[] }>}
 */
export function seriesSubmissionsOf(drafts = []) {
  const byBooking = new Map();
  for (const draft of drafts) {
    const [first, ...rest] = draft.alsoFor ?? [];
    if (!first) continue;
    if (!byBooking.has(first.bookingId)) byBooking.set(first.bookingId, []);
    byBooking.get(first.bookingId).push({ ...draft, alsoFor: rest });
  }
  return [...byBooking].map(([bookingId, list]) => ({
    bookingId,
    drafts: list,
  }));
}

/**
 * {@link seriesSubmissionsOf} with the booking of each request. A file whose
 * first date is no longer among the bookings - its booking ended since the
 * page was read - is not sent: it is refused as a guest's link to an ended
 * booking is.
 *
 * @template {{ id: number, alsoFor: Array<{ bookingId: string, fieldId: string }> }} T
 * @param {T[]} drafts
 * @param {Object[]} bookings The bookings of the page
 * @returns {{ requests: Array<{ booking: Object, drafts: T[] }>,
 *   gone: Array<{ id: number, refusal: { code: string, params: Object } }> }}
 */
export function seriesRequestsOf(drafts = [], bookings = []) {
  const requests = [];
  const gone = [];
  for (const { bookingId, drafts: list } of seriesSubmissionsOf(drafts)) {
    const booking = bookings.find((b) => b.id === bookingId);
    if (booking) {
      requests.push({ booking, drafts: list });
      continue;
    }
    gone.push(
      ...list.map((draft) => ({
        id: draft.id,
        refusal: { code: "customer_upload_link_expired", params: {} },
      })),
    );
  }
  return { requests, gone };
}

/** What the customer has to do first: rejected, overdue, open, submitted. */
const URGENCY = [S.REJECTED, S.OVERDUE, S.OPEN, S.SUBMITTED];

const ERROR_KEYS = Object.freeze({
  customer_upload_format_not_allowed: "format",
  customer_upload_too_large: "size",
  customer_upload_field_full: "fieldFull",
  customer_upload_required_missing: "requiredMissing",
  customer_upload_booking_limit: "bookingLimit",
  customer_upload_virus_found: "virus",
  customer_upload_scanner_unavailable: "scanner",
  customer_upload_rate_limited: "rateLimit",
  customer_upload_not_open: "notOpen",
  customer_upload_already_reviewed: "alreadyReviewed",
  customer_upload_file_missing: "fileMissing",
  customer_upload_field_not_found: "notFound",
  customer_upload_not_found: "notFound",
  booking_not_found: "notFound",
  customer_upload_link_invalid: "linkInvalid",
  customer_upload_link_expired: "linkExpired",
  customer_upload_target_invalid: "targetInvalid",
});

/**
 * Why the page of a guest's signed link shows no
 * booking, from the code the backend refuses the link with: `expired` after
 * the end of the booking, `invalid` for any other link, `error` for
 * anything else.
 *
 * @param {string|undefined} code
 * @returns {"expired"|"invalid"|"error"}
 */
export function linkRefusalOf(code) {
  if (code === "customer_upload_link_expired") return "expired";
  if (code === "customer_upload_link_invalid") return "invalid";
  return "error";
}

/**
 * The message key of a refusal, from the code the backend (or the page's own
 * check) answers; a generic one for anything else.
 *
 * @param {string|undefined} code
 * @returns {string}
 */
export function customerUploadErrorKey(code) {
  return `customerUploads.errors.${ERROR_KEYS[code] ?? "generic"}`;
}

/**
 * The code and parameters of a failed upload request as `useApiClient`
 * hands it back: `error.data` is the Nitro error, whose `data` is the
 * backend's error body (or the BFF's own refusal in the same shape).
 *
 * @param {{ statusCode?: number, data?: Object }|null} error
 * @returns {{ code: string|undefined, params: Object }}
 */
export function customerUploadErrorOf(error) {
  const body = error?.data?.data ?? error?.data ?? {};
  if (error?.statusCode === 429 && !body.code) {
    return { code: "customer_upload_rate_limited", params: {} };
  }
  return { code: body.code, params: body.params ?? {} };
}

/**
 * The upload fields a checkout asks for, as the
 * backend answers them with the offer: those "in the checkout", only while
 * customer uploads hold for the tenant, by its switch and the instance's,
 * each with the size limit that counts.
 *
 * @param {Object|null} bookable The offer of `GET /api/checkout/:id`
 * @returns {Array<{ id: string, label: string, hint: string,
 *   consentText: string, required: boolean, maxFiles: number,
 *   formats: string[], maxFileSizeMb: number }>}
 */
export function checkoutUploadFieldsOf(bookable) {
  const fields = bookable?.checkoutUploadFields;
  return Array.isArray(fields) ? fields : [];
}

/**
 * The upload fields a checkout asks for: those of every offer booked - the
 * offer and the add-ons with it, mandatory or chosen - each field once, as
 * the backend asks for the fields of every offer of a booking.
 *
 * @param {Array<Object|null>} bookables
 * @returns {Object[]}
 */
export function checkoutUploadFieldsOfBookables(bookables = []) {
  const seen = new Set();
  const fields = [];
  for (const bookable of bookables || []) {
    for (const field of checkoutUploadFieldsOf(bookable)) {
      if (seen.has(field.id)) continue;
      seen.add(field.id);
      fields.push(field);
    }
  }
  return fields;
}

/**
 * The upload fields „Vor Freigabe der Buchung“ of a bookable, as the page
 * „Buchungsstatus“ names them: as the backend answers them with the offer
 * (`releaseUploadFields`), only while customer uploads hold for the tenant,
 * by its switch and the instance's; required ones first, each group in the
 * bookable's order. None from a backend that does not send them yet.
 *
 * @param {Object|null} bookable The offer of `GET /api/checkout/:id`
 * @returns {Array<{ id: string, label: string, required: boolean }>}
 */
export function releaseUploadFieldsOf(bookable) {
  const fields = bookable?.releaseUploadFields;
  if (!Array.isArray(fields)) return [];
  return requiredFirst(fields);
}

const requiredFirst = (fields) => [
  ...fields.filter((field) => field.required),
  ...fields.filter((field) => !field.required),
];

/**
 * The upload fields „Vor Freigabe der Buchung“ some bookings of the booking
 * person still want a file for, read off their `customerUploadState`:
 * open, rejected or overdue, not those handed in or checked. The backend
 * sends no field while customer uploads are off, by the tenant's switch or
 * the instance's, and the fields of every offer of a booking, add-ons too.
 * Each field once, required ones first.
 *
 * @param {Object[]} bookings As `GET /api/bookings` answers them
 * @returns {Array<{ id: string, label: string, required: boolean,
 *   bookingId: string }>} `bookingId` is the first booking that wants it
 */
export function openReleaseFieldsOf(bookings = []) {
  const byId = new Map();
  for (const booking of bookings) {
    for (const field of customerUploadFieldsOf(booking)) {
      if (
        field.timing !== UPLOAD_TIMING_BEFORE_RELEASE ||
        !MISSING_FIELD_STATES.includes(field.state) ||
        byId.has(field.fieldId)
      ) {
        continue;
      }
      byId.set(field.fieldId, {
        id: field.fieldId,
        label: field.label,
        required: Boolean(field.required),
        bookingId: booking.id,
      });
    }
  }
  return requiredFirst([...byId.values()]);
}

/**
 * Whether a booking row of the page „Buchungsstatus“ waits for the tenant's
 * release. A booking the backend did not find (`success: false`) does not,
 * whatever status its row falls back to.
 *
 * @param {{ statusKey: string, success?: boolean }} row
 * @returns {boolean}
 */
export function waitsForRelease(row) {
  return (
    row?.success !== false &&
    row?.statusKey === BOOKING_STATUS_I18N.AWAITING_APPROVAL
  );
}

/**
 * The hint of the page „Buchungsstatus“ on the proofs due before the
 * release: once for the page, while one of its bookings waits for the
 * release ({@link waitsForRelease}).
 *
 * Where such a booking is the booking person's own, the hint names what its
 * state still wants ({@link openReleaseFieldsOf}) and opens „Nachweise
 * einreichen“ at the booking that wants the first field. Otherwise - a
 * guest, or signed in with a booking of someone else - it names the fields
 * of the page's bookable ({@link releaseUploadFieldsOf}) without a button:
 * the link comes by mail.
 *
 * @param {Object} page
 * @param {Array<{ id: string, statusKey: string, success?: boolean }>}
 *   [page.rows] The page's booking rows
 * @param {Object|null} [page.bookable] The offer of `GET /api/checkout/:id`
 * @param {Object[]|null} [page.ownBookings] The bookings of the person
 *   signed in, `[]` for a guest; `null` while not loaded yet
 * @returns {{ fields: Array<{ id: string, label: string,
 *   required: boolean }>, bookingId: string }|null} `bookingId` empty
 *   without a button; null without a hint
 */
export function releaseProofsHintOf({
  rows = [],
  bookable = null,
  ownBookings = [],
} = {}) {
  const waiting = rows.filter(waitsForRelease);
  if (waiting.length === 0 || ownBookings === null) return null;

  const ownWaiting = waiting
    .map((row) => ownBookings.find((booking) => booking?.id === row.id))
    .filter(Boolean);
  if (ownWaiting.length > 0) {
    const open = openReleaseFieldsOf(ownWaiting);
    if (open.length === 0) return null;
    return {
      fields: open.map(({ id, label, required }) => ({ id, label, required })),
      bookingId: open[0].bookingId,
    };
  }

  const fields = releaseUploadFieldsOf(bookable);
  return fields.length > 0 ? { fields, bookingId: "" } : null;
}

/**
 * What the checkout checks before a file is added to a field: size,
 * number, format, as on the page „Nachweise einreichen“.
 *
 * @param {{ name?: string, type?: string, size: number }} file
 * @param {Object} field An upload field of {@link checkoutUploadFieldsOf}
 * @param {number} chosen The files already chosen for the field
 * @returns {{ code: string, params: Object }|null} Null when it may go.
 */
export function precheckCheckoutUpload(file, field, chosen) {
  return precheckCustomerUpload(file, {
    ...field,
    remainingFiles: field.maxFiles - chosen,
  });
}

/**
 * The required upload fields of the checkout without a file.
 *
 * @param {Object[]} fields
 * @param {Record<string, File[]>} files The chosen files by field id
 * @returns {Object[]}
 */
export function missingCheckoutUploads(fields, files) {
  return fields.filter(
    (field) => field.required && !(files?.[field.id]?.length > 0),
  );
}

/** The form field of a multipart checkout that carries its JSON body. */
export const CHECKOUT_BODY_FIELD = "checkout";
/** The prefix of a file's form field; the id of its upload field follows. */
export const CHECKOUT_FILE_PREFIX = "customerUpload:";

/**
 * The parts of a multipart checkout, in their order: the checkout as JSON,
 * then each file under its field.
 *
 * @param {Object} body The checkout's body
 * @param {Record<string, File[]>} files The chosen files by field id
 * @returns {Array<[string, string|File]>}
 */
export function checkoutUploadParts(body, files) {
  const parts = [[CHECKOUT_BODY_FIELD, JSON.stringify(body)]];
  for (const [fieldId, chosen] of Object.entries(files || {})) {
    for (const file of chosen || []) {
      parts.push([`${CHECKOUT_FILE_PREFIX}${fieldId}`, file]);
    }
  }
  return parts;
}

/** Whether there is any file to send with the checkout. */
export function hasCheckoutUploads(files) {
  return Object.values(files || {}).some((chosen) => chosen?.length > 0);
}

const CHECKOUT_UPLOAD_REASONS = Object.freeze([
  "checkout.customer_upload_refused",
  "checkout.customer_upload_required",
]);

/**
 * A refused checkout as a refused customer upload: the backend's reasons
 * of the checkout (`error.reason` with the code in `params`), and the
 * storefront's own refusal before the backend (`code`).
 *
 * @param {Object|null} apiError `data.error` of the checkout, or the body
 *   of a failed request
 * @returns {{ code: string, params: Object }|null} Null for any other
 *   refusal.
 */
export function checkoutUploadRefusalOf(apiError) {
  if (!apiError || typeof apiError !== "object") return null;
  const params = apiError.params ?? {};
  if (CHECKOUT_UPLOAD_REASONS.includes(apiError.reason)) {
    return { code: params.code, params };
  }
  if (
    typeof apiError.code === "string" &&
    apiError.code.startsWith("customer_upload_")
  ) {
    return { code: apiError.code, params };
  }
  return null;
}

/** The title of a booking's bookable, empty without one. */
export function proofBookingTitleOf(booking) {
  return booking?.bookableItems?.[0]?._bookableUsed?.title ?? "";
}

/**
 * The proof the page „Nachweise einreichen“ opens at, from its query: the
 * button of the mail on a rejection or „Erneut anfordern“ names the
 * booking and the upload field (`?booking=…&field=…`).
 *
 * @param {Object} query The route's query
 * @returns {{ bookingId: string, fieldId: string|null }|null}
 */
export function proofTargetOf(query = {}) {
  const one = (value) => (Array.isArray(value) ? value[0] : value);
  const bookingId = one(query?.booking);
  const fieldId = one(query?.field);
  if (typeof bookingId !== "string" || !bookingId) return null;
  return {
    bookingId,
    fieldId: typeof fieldId === "string" && fieldId ? fieldId : null,
  };
}

/** The element id of a booking's section, or of one of its fields. */
export function proofAnchorId(bookingId, fieldId = null) {
  const safe = (value) => String(value).replace(/[^A-Za-z0-9_-]/g, "_");
  return fieldId
    ? `proof-${safe(bookingId)}-${safe(fieldId)}`
    : `proof-${safe(bookingId)}`;
}

/**
 * The way to the page „Nachweise einreichen“, opened at a booking and, where
 * named, at one of its upload fields - as the mail's button does.
 *
 * @param {string} bookingId
 * @param {string|null} [fieldId]
 * @param {((path: string) => string)|null} [tenantPath] The prefix of the
 *   page's tenant, `useTenantRoute().tenantPath`
 * @returns {{ path: string, query: Object }}
 */
export function proofPageLink(bookingId, fieldId = null, tenantPath = null) {
  const query = { booking: bookingId };
  if (fieldId) query.field = fieldId;
  const path = "/account/proofs";
  // Under `/t/:tenantID` the link stays there (`useTenantRoute().tenantPath`).
  return { path: tenantPath ? tenantPath(path) : path, query };
}

/**
 * The upload field of a booking the card leads to: the most urgent one not
 * checked, in the order of {@link URGENCY}; null while all are checked.
 *
 * @param {Object} booking
 * @returns {string|null} Its `fieldId`
 */
export function mostUrgentProofFieldOf(booking) {
  const fields = customerUploadFieldsOf(booking);
  for (const state of URGENCY) {
    const field = fields.find((candidate) => candidate.state === state);
    if (field) return field.fieldId;
  }
  return null;
}

/*
 * The upload fields "in the checkout" of a series:
 * the customer hands a file in once and chooses the bookings of the series
 * it counts for, each with the field the file was chosen for. A file of the
 * series is `{ key, fieldId, file, attempts }`, `attempts` the indices of
 * the series' booking attempts. A guest chooses as a signed-in customer does.
 */

/** A key for a new file of the series, unique among `uploads`. */
export function groupUploadKey(uploads = []) {
  const taken = new Set(uploads.map((upload) => upload.key));
  let n = uploads.length + 1;
  while (taken.has(`file-${n}`)) n += 1;
  return `file-${n}`;
}

/** The files of the series chosen for a field at one booking attempt. */
export function groupFilesAt(uploads, attempt, fieldId) {
  return (uploads || []).filter(
    (upload) => upload.fieldId === fieldId && upload.attempts.includes(attempt),
  );
}

/**
 * The bookings a new file of a field is for, before the customer changes
 * it: every booking with room left in the field.
 */
export function defaultGroupAttempts(field, uploads, memberCount) {
  return [...Array(memberCount).keys()].filter(
    (attempt) =>
      groupFilesAt(uploads, attempt, field.id).length < field.maxFiles,
  );
}

/**
 * What the series checkout checks before a file is added, as for a single
 * booking: size and format of the file, the number at each of its bookings.
 *
 * @returns {{ code: string, params: Object }|null} Null when it may go.
 */
export function precheckGroupCheckoutUpload(file, field, attempts, uploads) {
  const ofFile = precheckCheckoutUpload(file, field, 0);
  if (ofFile) return ofFile;
  const full =
    attempts.length === 0
      ? -1
      : attempts.find(
          (attempt) =>
            groupFilesAt(uploads, attempt, field.id).length >= field.maxFiles,
        );
  if (full === undefined) return null;
  return {
    code: "customer_upload_field_full",
    params: {
      maxFiles: field.maxFiles,
      ...(full >= 0 ? { attempt: full } : {}),
    },
  };
}

/**
 * The required upload fields of the checkout without a file, per booking
 * attempt of the series.
 *
 * @returns {{ attempt: number, field: Object }[]}
 */
export function missingGroupCheckoutUploads(fields, uploads, memberCount) {
  const missing = [];
  for (let attempt = 0; attempt < memberCount; attempt += 1) {
    for (const field of fields) {
      if (
        field.required &&
        groupFilesAt(uploads, attempt, field.id).length === 0
      ) {
        missing.push({ attempt, field });
      }
    }
  }
  return missing;
}

/**
 * `customerUploadTargets` of a series checkout: by the key of each file its
 * bookings, each with the file's field.
 */
export function customerUploadTargetsOf(uploads) {
  return Object.fromEntries(
    (uploads || []).map((upload) => [
      upload.key,
      upload.attempts.map((attempt) => ({ attempt, fieldId: upload.fieldId })),
    ]),
  );
}

/**
 * The parts of a multipart series checkout: the checkout with its targets
 * as JSON, then each file under its key.
 *
 * @returns {Array<[string, string|File]>}
 */
export function groupCheckoutUploadParts(body, uploads) {
  return [
    [
      CHECKOUT_BODY_FIELD,
      JSON.stringify({
        ...body,
        customerUploadTargets: customerUploadTargetsOf(uploads),
      }),
    ],
    ...(uploads || []).map((upload) => [
      `${CHECKOUT_FILE_PREFIX}${upload.key}`,
      upload.file,
    ]),
  ];
}
