import { isFreeBooking, isLiveBooking } from "~/utils/bookingStatus.js";
import {
  isValidBic,
  isValidIban,
  normalizeBic,
  normalizeIban,
} from "~/utils/iban.js";
import { safeDocumentUrlOf } from "~/utils/safeDocumentUrl.js";

/**
 * The withdrawal of a private customer. The backend
 * decides who is offered it - a live booking without a company, within 14
 * days of the booking - and answers it as `withdrawalUrl` with each of the
 * customer's bookings, `null` otherwise:
 *
 * - With a storefront at the instance (`STORE_FRONT_URL`) it is the address
 *   of the withdrawal form here; the signed-in customer reaches the same form
 *   without the token it carries for guests.
 * - Without one it stays the mail to the tenant (`mailto:`).
 *
 * The form creates a withdrawal request: the booking keeps its state and
 * stays booked until the tenant's staff accept or reject it.
 */

/** The hook the backend keeps an open withdrawal request in. */
const WITHDRAWAL_REQUEST_HOOK = "WITHDRAWAL_REQUEST";

/** The longest message to the tenant the backend keeps. */
export const MESSAGE_MAX_LENGTH = 2000;

/** How a paid booking's refund reaches the customer. */
export const REFUND_METHOD = Object.freeze({
  /** A note for the staff: refund the way it was paid. */
  ORIGINAL: "ORIGINAL_PAYMENT",
  /** A transfer to the account the customer names. */
  BANK: "BANK_TRANSFER",
});

/**
 * The open withdrawal request on a booking, as its hook in the booking list
 * names it: when it came in, the refund chosen and the IBAN masked. `null`
 * when none is open. A hook on a booking that is no longer live is history.
 *
 * @param {{ hooks?: Array<{ type?: string, timeCreated?: number, payload?: { refundMethod?: string, ibanMasked?: string } }> }} booking
 * @returns {{ timeCreated: number | null, refundMethod: string | null, ibanMasked: string } | null}
 */
export function openWithdrawalRequestOf(booking) {
  if (!isLiveBooking(booking) || !Array.isArray(booking?.hooks)) {
    return null;
  }
  const hook = booking.hooks.find(
    (entry) => entry?.type === WITHDRAWAL_REQUEST_HOOK,
  );
  if (!hook) {
    return null;
  }
  // The booking list answers the hook's bank details masked, the IBAN as
  // `****3000`; the form's own answer names it `ibanMasked`.
  const payload = hook.payload ?? {};
  return withdrawalRequestOf({
    timeCreated: hook.timeCreated,
    refundMethod: payload.refundMethod,
    ibanMasked: payload.ibanMasked ?? payload.bankDetails?.iban,
  });
}

/** An open withdrawal request read into the fields the storefront shows. */
function withdrawalRequestOf(request) {
  if (!request || typeof request !== "object") {
    return null;
  }
  const timeCreated = Number(request.timeCreated);
  const refundMethod = Object.values(REFUND_METHOD).includes(
    request.refundMethod,
  )
    ? request.refundMethod
    : null;
  return {
    timeCreated: Number.isFinite(timeCreated) ? timeCreated : null,
    refundMethod,
    ibanMasked:
      typeof request.ibanMasked === "string" ? request.ibanMasked.trim() : "",
  };
}

/** The storefront's own path to the withdrawal form of a booking. */
function withdrawalFormPathOf(booking) {
  return `/withdrawal/${encodeURIComponent(
    booking.tenantId,
  )}/${encodeURIComponent(booking.id)}`;
}

/**
 * The mail of the withdrawal to open, for a live booking the backend offers
 * it for by mail (an instance without storefront); `null` otherwise.
 *
 * @param {{ withdrawalUrl?: string | null }} booking
 * @returns {string | null}
 */
export function withdrawalUrlOf(booking) {
  const url = booking?.withdrawalUrl;
  if (!isLiveBooking(booking) || typeof url !== "string") {
    return null;
  }
  return url.startsWith("mailto:") ? url : null;
}

/**
 * The query the navigation carries on from a page, without the token of the
 * withdrawal form: it is the guest's key to one booking and must not travel
 * to other pages' addresses. The form also stands under a tenant's prefix
 * (`/t/:tenantID/withdrawal/…`).
 *
 * @param {string} path
 * @param {Record<string, unknown>} query
 */
export function withoutWithdrawalToken(path, query) {
  const formPath = /^(?:\/t\/[^/]+)?\/withdrawal\//.test(String(path ?? ""));
  if (!formPath || !query?.token) {
    return query;
  }
  const { token: _token, ...rest } = query;
  return rest;
}

/**
 * Where the action „Buchung widerrufen“ leads: the form here, or the mail
 * to the tenant where the instance has no storefront. `null` where the
 * backend offers none, for a booking that is no longer live, and while a
 * withdrawal request is open.
 *
 * @param {{ id?: string, tenantId?: string, withdrawalUrl?: string | null }} booking
 * @returns {{ kind: "form", to: string } | { kind: "mail", href: string } | null}
 */
export function withdrawalTargetOf(booking) {
  const url = booking?.withdrawalUrl;
  if (
    !isLiveBooking(booking) ||
    typeof url !== "string" ||
    openWithdrawalRequestOf(booking)
  ) {
    return null;
  }
  const mail = withdrawalUrlOf(booking);
  if (mail) {
    return { kind: "mail", href: mail };
  }
  if (/^https?:\/\//i.test(url) && booking.tenantId && booking.id) {
    return { kind: "form", to: withdrawalFormPathOf(booking) };
  }
  return null;
}

/** The hint beside the action, which differs between form and mail. */
export function withdrawalHintKeyOf(target) {
  return target?.kind === "form"
    ? "booking.withdrawal.hintForm"
    : "booking.withdrawal.hint";
}

/**
 * The withdrawal as an entry of the BookingCard's menu, under the
 * cancellation: it leads where the detail page's button leads. The hint is
 * no description here but the entry's tooltip, rendered in the slot
 * `withdrawal`. `null` where there is no action.
 *
 * @param {{ withdrawalUrl?: string | null }} booking
 * @param {(key: string) => string} t
 */
export function withdrawalMenuItemOf(booking, t) {
  const target = withdrawalTargetOf(booking);
  if (!target) {
    return null;
  }
  const item = {
    label: t("booking.withdrawal.action"),
    slot: "withdrawal",
    hint: t(withdrawalHintKeyOf(target)),
  };
  return target.kind === "form"
    ? { ...item, icon: "i-lucide-file-pen-line", to: target.to }
    : { ...item, icon: "i-lucide-mail", to: target.href, external: true };
}

/**
 * The tenant's right of withdrawal, which the checkout links: the backend's
 * public tenant export carries its absolute address as `rightOfWithdrawalUrl`.
 * `null` without one, or where it is not an http(s) address.
 *
 * @param {{ rightOfWithdrawalUrl?: string | null } | null} tenant
 * @returns {string | null}
 */
export function rightOfWithdrawalUrlOf(tenant) {
  return safeDocumentUrlOf(tenant?.rightOfWithdrawalUrl);
}

/**
 * The backend's answer for the form, read into what the page shows. The same
 * answer serves the guest with the token from the mail and the signed-in
 * owner without one:
 *
 * `{ booking: { id, tenantId, title, bookableTitles, timeBegin, timeEnd, priceEur }, tenantName,
 *    group: { id, bookingCount, withdrawableCount, paid, paidCount, amountEur, priceEur } | null,
 *    paid, amountEur, withdrawalOffered,
 *    openRequest: { timeCreated, refundMethod, ibanMasked } | null }`
 *
 * A price of 0 makes the booking, or the series' open dates, `free`: unpaid
 * with nothing to pay. Without a price - an older backend - it is not.
 *
 * `null` for an answer that names no booking.
 */
function positiveOrNull(value) {
  return Number.isFinite(value) && value > 0 ? value : null;
}

/** Free: unpaid with nothing to pay, by the price of `priced`. */
function isFreeUnpaid(paid, priced) {
  return paid !== true && isFreeBooking(priced);
}

function countOf(value) {
  const count = Number(value);
  return Number.isFinite(count) ? count : 0;
}

/**
 * The series of the booking: its size and the dates still open for a
 * withdrawal together (`withdrawableCount`, this booking among them), with
 * what was paid for those.
 */
function seriesOf(group) {
  const bookingCount = Number(group?.bookingCount);
  if (!group?.id || !Number.isFinite(bookingCount)) return null;
  return {
    id: String(group.id),
    bookingCount,
    withdrawableCount: countOf(group.withdrawableCount),
    paid: group.paid === true,
    // The open dates paid for: the refund `amountEur` is theirs.
    paidCount: countOf(group.paidCount),
    amountEur: positiveOrNull(Number(group.amountEur)),
    free: isFreeUnpaid(group.paid, group),
  };
}

/** What a withdrawal takes: this booking alone, or the series' open dates. */
export const WITHDRAWAL_SCOPE = Object.freeze({
  BOOKING: "booking",
  SERIES: "series",
});

/** Whether the form offers the series: more than this date still open. */
export function offersSeriesWithdrawal(details) {
  return (details?.group?.withdrawableCount ?? 0) > 1;
}

/** The figures the form works with for the scope chosen. */
export function withdrawalScopeOf(details, scope) {
  if (scope === WITHDRAWAL_SCOPE.SERIES && offersSeriesWithdrawal(details)) {
    const { paid, amountEur, paidCount, free } = details.group;
    return { paid, amountEur, paidCount, free };
  }
  return {
    paid: details.paid,
    amountEur: details.amountEur,
    paidCount: details.paid ? 1 : 0,
    free: details.free,
  };
}

export function readWithdrawalForm(answer) {
  const booking = answer?.booking;
  if (!booking || typeof booking !== "object" || !booking.id) {
    return null;
  }
  const amountEur = Number(answer.amountEur);
  return {
    booking: {
      id: String(booking.id),
      tenantId: booking.tenantId ?? null,
      title: typeof booking.title === "string" ? booking.title : "",
      // The objects booked, one per line; older answers name one `title`.
      bookableTitles: Array.isArray(booking.bookableTitles)
        ? booking.bookableTitles.filter(
            (title) => typeof title === "string" && title.trim(),
          )
        : typeof booking.title === "string" && booking.title
          ? [booking.title]
          : [],
      timeBegin: Number.isFinite(booking.timeBegin) ? booking.timeBegin : null,
      timeEnd: Number.isFinite(booking.timeEnd) ? booking.timeEnd : null,
    },
    tenantName: typeof answer.tenantName === "string" ? answer.tenantName : "",
    group: seriesOf(answer.group),
    paid: answer.paid === true,
    free: isFreeUnpaid(answer.paid, booking),
    amountEur: positiveOrNull(amountEur),
    withdrawalOffered: answer.withdrawalOffered === true,
    openRequest: withdrawalRequestOf(answer.openRequest),
  };
}

/**
 * The form's fields with what is wrong with them, as i18n keys; an empty
 * object when it can be sent. An unpaid booking asks for nothing. A paid one
 * asks for the refund; the bank transfer needs holder, a valid IBAN, a valid
 * BIC where one is given, and the consent.
 *
 * @param {{ refundMethod?: string | null, accountHolder?: string, iban?: string, bic?: string, consent?: boolean }} form
 * @param {{ paid: boolean }} options
 * @returns {Record<string, string>}
 */
export function withdrawalFormErrorsOf(form, { paid }) {
  const errors = {};
  if (!paid) {
    return errors;
  }
  if (!Object.values(REFUND_METHOD).includes(form.refundMethod)) {
    errors.refundMethod = "booking.withdrawal.form.refundMethodRequired";
    return errors;
  }
  if (form.refundMethod !== REFUND_METHOD.BANK) {
    return errors;
  }
  if (!String(form.accountHolder ?? "").trim()) {
    errors.accountHolder = "booking.withdrawal.form.accountHolderRequired";
  }
  if (!normalizeIban(form.iban)) {
    errors.iban = "booking.withdrawal.form.ibanRequired";
  } else if (!isValidIban(form.iban)) {
    errors.iban = "booking.withdrawal.form.ibanInvalid";
  }
  if (normalizeBic(form.bic) && !isValidBic(form.bic)) {
    errors.bic = "booking.withdrawal.form.bicInvalid";
  }
  if (form.consent !== true) {
    errors.consent = "booking.withdrawal.form.consentRequired";
  }
  return errors;
}

/** The fields of a transfer, asked for only with `REFUND_METHOD.BANK`. */
const BANK_FIELDS = ["accountHolder", "iban", "bic", "consent"];

/** The fields of the refund, asked for only where the dates are paid. */
const REFUND_FIELDS = ["refundMethod", ...BANK_FIELDS];

/**
 * The backend's verdicts on fields the form still keeps: a field the
 * customer changed drops its own; with a refund other than the transfer the
 * hidden bank fields drop theirs, and where the chosen dates are unpaid -
 * no refund asked for - every refund field does. Hidden, they would block
 * sending unseen.
 *
 * @param {Record<string, string>} errors The verdicts so far, by field
 * @param {Record<string, unknown>} now The form as it is now
 * @param {Record<string, unknown> | undefined} before The form before
 * @param {{ paid?: boolean }} [scope] Whether the chosen dates are paid
 * @returns {Record<string, string>}
 */
export function keptServerErrorsOf(errors, now, before, { paid = true } = {}) {
  return Object.fromEntries(
    Object.entries(errors).filter(
      ([field]) =>
        now[field] === before?.[field] &&
        (paid || !REFUND_FIELDS.includes(field)) &&
        (now.refundMethod === REFUND_METHOD.BANK ||
          !BANK_FIELDS.includes(field)),
    ),
  );
}

/**
 * The body the BFF sends on: the token from the mail where there is one,
 * the series where its open dates are withdrawn together, the optional
 * message to the tenant,
 * and for a paid booking the refund - with the bank details and consent
 * only for the transfer.
 */
export function withdrawalRequestBodyOf(form, { paid, token, scope }) {
  const body = {};
  if (token) body.token = token;
  if (scope === WITHDRAWAL_SCOPE.SERIES) body.scope = WITHDRAWAL_SCOPE.SERIES;
  const message = String(form.message ?? "")
    .trim()
    .slice(0, MESSAGE_MAX_LENGTH);
  if (message) body.message = message;
  if (!paid) {
    return body;
  }
  body.refundMethod = form.refundMethod;
  if (form.refundMethod === REFUND_METHOD.BANK) {
    const bic = normalizeBic(form.bic);
    body.bankDetails = {
      accountHolder: String(form.accountHolder ?? "").trim(),
      iban: normalizeIban(form.iban),
      ...(bic ? { bic } : {}),
    };
    body.consent = form.consent === true;
  }
  return body;
}

/**
 * The failure a refused withdrawal request names:
 * - `invalidLink`: the token is wrong or the booking is not the user's (401, 403, 404)
 * - `notOffered`: no longer offered, such as after 14 days (403 `withdrawal_not_offered`, 409)
 * - `alreadyOpen`: a withdrawal request is open already (409 `withdrawal_request_open`)
 * - `field`: the backend's own check of a field (400), with the field
 * `null` for everything else: the form stays and can be sent again.
 */
export const WITHDRAWAL_FAILURE = Object.freeze({
  INVALID_LINK: "invalidLink",
  NOT_OFFERED: "notOffered",
  ALREADY_OPEN: "alreadyOpen",
  FIELD: "field",
});

/** The backend's 400 codes and the field each lands on. */
const FIELD_CODES = Object.freeze({
  refund_method_required: [
    "refundMethod",
    "booking.withdrawal.form.refundMethodRequired",
  ],
  account_holder_required: [
    "accountHolder",
    "booking.withdrawal.form.accountHolderRequired",
  ],
  iban_invalid: ["iban", "booking.withdrawal.form.ibanInvalid"],
  bic_invalid: ["bic", "booking.withdrawal.form.bicInvalid"],
  consent_required: ["consent", "booking.withdrawal.form.consentRequired"],
});

/**
 * @returns {{ kind: string, field?: string, messageKey?: string } | null}
 */
export function resolveWithdrawalFailure(error) {
  const status = error?.statusCode;
  const envelope = error?.data;
  const body = envelope && typeof envelope === "object" ? envelope.data : null;
  const code = body && typeof body === "object" ? body.code : undefined;

  if (status === 400 && FIELD_CODES[code]) {
    const [field, messageKey] = FIELD_CODES[code];
    return { kind: WITHDRAWAL_FAILURE.FIELD, field, messageKey };
  }
  if (status === 409 && code === "withdrawal_request_open") {
    return { kind: WITHDRAWAL_FAILURE.ALREADY_OPEN };
  }
  if (status === 409 || (status === 403 && code === "withdrawal_not_offered")) {
    return { kind: WITHDRAWAL_FAILURE.NOT_OFFERED };
  }
  if (status === 401 || status === 403 || status === 404) {
    return { kind: WITHDRAWAL_FAILURE.INVALID_LINK };
  }
  return null;
}

/**
 * Whether a focus lands on the menu entry that holds the withdrawal's label:
 * that entry itself, not the menu around it - which also holds the label and
 * takes the focus when the pointer leaves an entry for the menu's padding.
 *
 * @param {EventTarget | null} target What the focus lands on
 * @param {Element | null} label The withdrawal's label in the menu
 * @returns {boolean}
 */
export function focusOnWithdrawalItem(target, label) {
  const item = label?.closest?.('[role="menuitem"]');
  return !!item && target === item;
}
