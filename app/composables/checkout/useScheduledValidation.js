import { ref } from "vue";

/**
 * Runs the checkout's price check after a pause in the changes (debounce).
 * `scheduled` is true from the change until the check starts, so the page
 * counts a scheduled check as an open one, as it does a running one
 * (ECCdigital/tickets#1617): the summary still holds the last result then.
 *
 * @param {() => unknown} validate
 * @param {number} delayMs
 */
export function useScheduledValidation(validate, delayMs) {
  const scheduled = ref(false);
  let timer = null;

  function cancel() {
    clearTimeout(timer);
    timer = null;
    scheduled.value = false;
  }

  function schedule() {
    clearTimeout(timer);
    scheduled.value = true;
    timer = setTimeout(() => {
      timer = null;
      scheduled.value = false;
      validate();
    }, delayMs);
  }

  return { scheduled, schedule, cancel };
}
