import { checkoutErrorMessage } from "~/utils/checkoutErrors.js";

/**
 * The message of a refused or failed checkout in the current language: the
 * code, its `params`, cause, action and both as one `text`. See
 * `checkoutErrorMessage` for the forms it reads and its options.
 *
 * @returns {(failure: unknown, options?: { stage?: "check"|"complete", fallback?: string }) => { code: string|null, params: object, cause: string, action: string, text: string }}
 */
export function useCheckoutErrorMessage() {
  const { t, te } = useI18n();
  return (failure, options) => checkoutErrorMessage(failure, { t, te }, options);
}
