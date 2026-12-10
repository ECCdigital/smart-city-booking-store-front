import { getCurrentScope, onScopeDispose, ref } from "vue";

/**
 * Runs the checkout's price check after a pause in the changes (debounce).
 * `scheduled` is true from the change until the check starts, so the page
 * counts a scheduled check as an open one, as it does a running one
 * (ECCdigital/tickets#1617): the summary still holds the last result then.
 * Leaving the page before the check starts drops it.
 */
export function useScheduledValidation(
  validate: () => unknown,
  delayMs: number,
) {
  const scheduled = ref(false);
  let timer: ReturnType<typeof setTimeout> | undefined;

  function cancel() {
    clearTimeout(timer);
    timer = undefined;
    scheduled.value = false;
  }

  if (getCurrentScope()) onScopeDispose(cancel);

  function schedule() {
    clearTimeout(timer);
    scheduled.value = true;
    timer = setTimeout(() => {
      timer = undefined;
      scheduled.value = false;
      validate();
    }, delayMs);
  }

  return { scheduled, schedule, cancel };
}
