/**
 * Text in colour on the forms behind the links of the mails: darker shades
 * than the theme's, so it keeps 4.5:1 against the page and the soft alert in
 * both colour modes (WCAG 1.4.3).
 */

/** For `UFormField`. */
export const FIELD_UI = Object.freeze({
  error: "text-red-700 dark:text-red-300",
});

const alertUiOf = (colour) =>
  Object.freeze({ title: colour, description: colour, icon: colour });

/** For a soft `UAlert` in `error`. */
export const ERROR_ALERT_UI = alertUiOf("text-red-800 dark:text-red-200");
/** For a soft `UAlert` in `warning`. */
export const WARNING_ALERT_UI = alertUiOf("text-amber-900 dark:text-amber-100");
