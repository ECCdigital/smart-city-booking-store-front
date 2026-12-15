import { useBookings } from "~/composables/api/useBookings.js";
import {
  isCancellationDone,
  readCancellationConfirmation,
  readConfirmationOutcome,
  resolveCancellationConfirmationFailure,
  settledOutcomeOf,
} from "~/utils/bookingCancellationConfirmation.js";
import {
  CANCELLATION_REQUEST_FAILURE,
  standingRefusalOf,
} from "~/utils/bookingCancellationRequest.js";

/** What the page „Stornierung bestätigen“ shows. */
export const CONFIRMATION_STATE = Object.freeze({
  LOADING: "loading",
  INVALID_LINK: "invalidLink",
  LOAD_FAILED: "loadFailed",
  BLOCKED: "blocked",
  READY: "ready",
  DONE: "done",
});

const isInvalidLink = (failure) =>
  failure?.kind === CANCELLATION_REQUEST_FAILURE.INVALID_LINK;

/**
 * The confirmation of the cancellation request `hookId`: the preview, the
 * click and what came of it. The page awaits `loaded` and puts it into words.
 *
 * @param {Record<"tenantID" | "bookingID" | "hookId", import("vue").Ref<string>>} link
 */
export function useCancellationConfirmation({ tenantID, bookingID, hookId }) {
  const { getCancellationConfirmation, confirmCancellation } = useBookings();

  /**
   * `{ view, failure }`: the failure stays a value, so it reaches the client
   * from server rendering as it is. Without either the page could not load.
   */
  const preview = useAsyncData(
    () => `cancellation-confirmation:${tenantID.value}:${bookingID.value}`,
    async () => {
      try {
        const view = readCancellationConfirmation(
          await getCancellationConfirmation(
            tenantID.value,
            bookingID.value,
            hookId.value,
          ),
        );
        return { view, failure: null };
      } catch (error) {
        return {
          view: null,
          failure: resolveCancellationConfirmationFailure(error),
        };
      }
    },
  );
  const { data: answer, pending, refresh } = preview;
  const view = computed(() => answer.value?.view ?? null);

  const confirming = ref(false);
  const confirmFailed = ref(false);
  /** What the last click came to, as `readConfirmationOutcome` reads it. */
  const outcome = ref(null);
  /** Refused, but what the preview names by now can still be confirmed. */
  const changed = ref(false);
  /** What the page knew at the click, for when the preview is gone after it. */
  const atClick = ref({ several: false, receiptIds: [] });
  /** A click cancelled a booking that brings a cancellation receipt. */
  const receiptExpected = ref(false);
  /** The refusal that ended the confirmation for good. */
  const refusal = ref(null);

  const done = computed(() => isCancellationDone(outcome.value));
  /** Some dates are cancelled, others failed and can be confirmed again. */
  const partial = computed(() => outcome.value !== null && !done.value);
  const several = computed(() =>
    view.value ? view.value.bookings.length > 1 : atClick.value.several,
  );

  const state = computed(() => {
    if (done.value) return CONFIRMATION_STATE.DONE;
    if (pending.value && !answer.value) return CONFIRMATION_STATE.LOADING;
    if (isInvalidLink(refusal.value) || isInvalidLink(answer.value?.failure)) {
      return CONFIRMATION_STATE.INVALID_LINK;
    }
    // Nothing left to confirm, also where the preview does not load again.
    if (refusal.value) return CONFIRMATION_STATE.BLOCKED;
    if (!view.value) return CONFIRMATION_STATE.LOAD_FAILED;
    return view.value.cancellable
      ? CONFIRMATION_STATE.READY
      : CONFIRMATION_STATE.BLOCKED;
  });

  /** The preview names the reason; the refusal's own only where it does not. */
  const blockedReason = computed(
    () => view.value?.blockedReason ?? refusal.value?.reason ?? null,
  );

  /**
   * Reads the preview again. Gone after a click that failed at some dates,
   * nothing more can be confirmed here.
   */
  async function reload() {
    await refresh();
    if (partial.value && isInvalidLink(answer.value?.failure)) {
      outcome.value = settledOutcomeOf(outcome.value);
    }
  }

  /**
   * Confirms the request. Resolves whether the page says something new by
   * then; a failure that may be tried again stands beside the button.
   */
  async function confirm() {
    if (confirming.value) return false;
    confirming.value = true;
    confirmFailed.value = false;
    atClick.value = {
      several: several.value,
      receiptIds: view.value.receiptIds,
    };
    try {
      return await onAnswered(
        readConfirmationOutcome(
          await confirmCancellation(
            tenantID.value,
            bookingID.value,
            hookId.value,
          ),
        ),
      );
    } catch (error) {
      return await onRefused(
        resolveCancellationConfirmationFailure(error, {
          several: several.value,
        }),
      );
    } finally {
      confirming.value = false;
    }
  }

  /** The backend did something: what, stands at each booking of its answer. */
  async function onAnswered(answered) {
    if (!answered?.cancelled.length) {
      confirmFailed.value = true;
      return false;
    }
    changed.value = false;
    outcome.value = answered;
    receiptExpected.value ||= answered.cancelled.some(({ id }) =>
      atClick.value.receiptIds.includes(id),
    );
    if (partial.value) {
      await reload();
    }
    return true;
  }

  /**
   * Nothing was cancelled. Without a failure named it may be tried again.
   * Where the booking stands in the way, its state has changed since the page
   * loaded: the preview, read again, names the reason, that the request went
   * with it, or what may still be confirmed.
   */
  async function onRefused(failure) {
    if (!failure) {
      confirmFailed.value = true;
      return false;
    }
    if (isInvalidLink(failure)) {
      refusal.value = failure;
      return true;
    }
    // What the click before came to is outdated; the preview names it as well.
    outcome.value = null;
    await refresh();
    refusal.value = standingRefusalOf(failure, view.value);
    changed.value = refusal.value === null;
    return true;
  }

  return {
    loaded: preview,
    pending,
    view,
    state,
    several,
    receiptExpected,
    blockedReason,
    confirming,
    confirmFailed,
    outcome,
    partial,
    changed,
    reload,
    confirm,
  };
}
