import {
  isValidBic,
  isValidIban,
  normalizeBic,
  normalizeIban,
} from "~/utils/iban.js";

/**
 * What a cancellation asks the customer for, in the dialog of the account and
 * on the cancellation page: the reason, and for a paid booking how the refund
 * reaches them.
 */

/** How the customer settles the refund of a paid booking. */
export const BANK_MODE = Object.freeze({
  /** With the bank details named now. */
  FORM: "form",
  /** By e-mail, later. */
  EMAIL: "email",
});

/**
 * @typedef {{ reason: string, bankMode: string, accountHolder: string, iban: string, bic: string, bankName: string }} CancellationForm
 */

/** @returns {CancellationForm} */
export function emptyCancellationForm() {
  return {
    reason: "",
    bankMode: BANK_MODE.EMAIL,
    accountHolder: "",
    iban: "",
    bic: "",
    bankName: "",
  };
}

/** Whether the form asks for the bank details right now. */
function asksBankDetails(form, paid) {
  return paid && form.bankMode === BANK_MODE.FORM;
}

/**
 * The form's fields with what is wrong with them, as i18n keys; an empty
 * object when it can be sent. Every bank field is optional, a given IBAN or
 * BIC has to be valid.
 *
 * @param {CancellationForm} form
 * @param {{ paid: boolean }} options
 * @returns {{ reason?: string, iban?: string, bic?: string }}
 */
export function cancellationFormErrorsOf(form, { paid }) {
  const errors = {};
  if (!form.reason.trim()) {
    errors.reason = "booking.cancellation.reasonRequired";
  }
  if (asksBankDetails(form, paid)) {
    if (form.iban && !isValidIban(form.iban)) {
      errors.iban = "booking.cancellation.ibanInvalid";
    }
    if (form.bic && !isValidBic(form.bic)) {
      errors.bic = "booking.cancellation.bicInvalid";
    }
  }
  return errors;
}

/**
 * The backend's verdicts on fields the form still holds: a field the customer
 * changed drops its own, a bank field no longer asked for as well - hidden,
 * it would block sending unseen.
 *
 * @param {Record<string, string>} errors The verdicts so far, by field
 * @param {CancellationForm} now
 * @param {CancellationForm} before
 * @param {{ paid: boolean }} options
 * @returns {Record<string, string>}
 */
export function keptFieldErrorsOf(errors, now, before, { paid }) {
  return Object.fromEntries(
    Object.entries(errors).filter(
      ([field]) =>
        now[field] === before[field] &&
        (field === "reason" || asksBankDetails(now, paid)),
    ),
  );
}

/**
 * What the form sends: the reason, the bank details where it asks for them,
 * and the scope where the customer had a choice (`CANCELLATION_SCOPE`).
 *
 * @param {CancellationForm} form
 * @param {{ paid: boolean, scope?: string }} options
 */
export function cancellationBodyOf(form, { paid, scope }) {
  const body = { reason: form.reason.trim() };
  if (scope) {
    body.scope = scope;
  }
  if (asksBankDetails(form, paid)) {
    body.bankDetails = {
      accountHolder: form.accountHolder.trim(),
      iban: normalizeIban(form.iban),
      bic: normalizeBic(form.bic),
      bankName: form.bankName.trim(),
    };
  }
  return body;
}
