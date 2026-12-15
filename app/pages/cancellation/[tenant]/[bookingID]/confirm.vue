<template>
  <CancellationPage
    :title="$t('booking.cancellationConfirmation.title')"
    :intro="
      state === STATE.READY
        ? $t('booking.cancellationConfirmation.intro', {
            button: $t('booking.cancellation.confirm'),
          })
        : ''
    "
    :loading="state === STATE.LOADING"
    :loading-text="$t('booking.cancellationConfirmation.loading')"
    :busy="pending || confirming"
  >
    <CancellationNotice
      v-if="state === STATE.INVALID_LINK"
      ref="result"
      tone="warning"
      :title="$t('booking.cancellationConfirmation.invalidLinkTitle')"
      :text="$t('booking.cancellationConfirmation.invalidLinkText')"
    >
      <UButton
        v-if="isLoggedIn"
        color="primary"
        variant="soft"
        to="/account/bookings"
      >
        {{ $t("booking.cancellationRequest.toBookings") }}
      </UButton>
    </CancellationNotice>

    <CancellationOutcome
      v-else-if="state === STATE.DONE"
      ref="result"
      tone="done"
      :badge="$t('booking.cancellationConfirmation.doneBadge')"
      :title="$t('booking.cancellationConfirmation.doneTitle')"
      :booking-id="several ? '' : bookingID"
    >
      <p>{{ doneText }}</p>
      <template v-if="several" #dates>
        <CancellationDateList
          v-for="group in outcomeGroups"
          :key="group.name"
          :name="group.name"
          :heading="
            $t(`booking.cancellationConfirmation.series.${group.name}`, {
              count: group.dates.length,
            })
          "
          :dates="group.dates"
        />
      </template>
    </CancellationOutcome>

    <div v-else class="flex flex-col gap-6">
      <!-- What the last click came to, above what is left to confirm. -->
      <CancellationNotice
        v-if="partial"
        ref="clickNotice"
        tone="warning"
        :title="$t('booking.cancellationConfirmation.series.partialTitle')"
        :text="partialText"
      />
      <CancellationNotice
        v-else-if="seriesChanged && state === STATE.READY"
        ref="clickNotice"
        tone="warning"
        :title="$t('booking.cancellationConfirmation.series.changedTitle')"
        :text="$t('booking.cancellationConfirmation.series.changedText')"
      />

      <template v-if="state === STATE.LOAD_FAILED">
        <CancellationNotice
          ref="result"
          :title="$t('booking.cancellationConfirmation.loadFailedTitle')"
          :text="$t('booking.cancellationRequest.loadFailedText')"
        >
          <UButton
            color="primary"
            variant="soft"
            icon="i-lucide-refresh-cw"
            :loading="pending"
            @click="reload"
          >
            {{ $t("booking.cancellationRequest.retry") }}
          </UButton>
        </CancellationNotice>
        <CancellationSeriesCard
          v-if="partial"
          class="max-w-3xl"
          :groups="outcomeGroups"
        />
      </template>

      <template v-else-if="state === STATE.BLOCKED">
        <CancellationNotice
          ref="result"
          tone="warning"
          :title="$t(blockedTexts.titleKey)"
          :text="$t(blockedTexts.textKey, { tenant: tenantLabel })"
          :hint="blockedHint"
        />
        <CancellationSeriesCard
          v-if="several"
          class="max-w-3xl"
          :groups="[{ name: 'all', dates: view.bookings }]"
          :tenant-name="view.tenantName"
        />
        <CancellationBookingCard
          v-else-if="view"
          class="max-w-3xl"
          :booking="view.bookings[0]"
          :tenant-name="view.tenantName"
        />
      </template>

      <CancellationConfirmation
        v-else
        :view="view"
        :tenant-name="tenantLabel"
        :confirming="confirming"
        :failed="confirmFailed"
        :failed-ids="failedIds"
        @confirm="confirm"
      />
    </div>
  </CancellationPage>
</template>

<script setup>
import CancellationBookingCard from "~/components/cancellation/CancellationBookingCard.vue";
import CancellationConfirmation from "~/components/cancellation/CancellationConfirmation.vue";
import CancellationDateList from "~/components/cancellation/CancellationDateList.vue";
import CancellationNotice from "~/components/cancellation/CancellationNotice.vue";
import CancellationOutcome from "~/components/cancellation/CancellationOutcome.vue";
import CancellationPage from "~/components/cancellation/CancellationPage.vue";
import CancellationSeriesCard from "~/components/cancellation/CancellationSeriesCard.vue";
import { useBookings } from "~/composables/api/useBookings.js";
import {
  isCancellationDone,
  readCancellationConfirmation,
  readConfirmationOutcome,
  resolveCancellationConfirmationFailure,
  settledOutcomeOf,
} from "~/utils/bookingCancellationConfirmation.js";
import {
  BLOCKED_REASON,
  CANCELLATION_REQUEST_FAILURE,
  blockedTextsOf,
} from "~/utils/bookingCancellationRequest.js";
import { useAuthStore } from "~~/stores/auth.js";
import { useBookingStore } from "~~/stores/bookings.js";

/**
 * The page „Stornierung bestätigen“ of the link in the second mail: what the
 * cancellation request covers and the refund of now, and one click cancels.
 * A request for a series names every date of it: those left out with the
 * reason, and after the click which are cancelled and which to try again.
 * The id of the request in the address (`hookId`) stands in for the sign-in.
 * Loading the page changes nothing, only the click confirms.
 *
 * The parameter is `tenant` for the reason the cancellation page beside it
 * names. The id stays out of every link (`utils/addressKey.js`).
 */

definePageMeta({
  layout: "checkout",
});

const STATE = Object.freeze({
  LOADING: "loading",
  INVALID_LINK: "invalidLink",
  LOAD_FAILED: "loadFailed",
  BLOCKED: "blocked",
  READY: "ready",
  DONE: "done",
});

const { t } = useI18n();
usePageTitle(() => t("meta.pages.cancellationConfirmation"));
// The id in the address is the key to this cancellation: no referrer carries
// it on, and search engines leave the page out.
useHead({
  meta: [
    { name: "referrer", content: "no-referrer" },
    { name: "robots", content: "noindex, nofollow" },
  ],
});

const route = useRoute();
const authStore = useAuthStore();
const bookingStore = useBookingStore();
const { getCancellationConfirmation, confirmCancellation } = useBookings();

const isLoggedIn = computed(() => authStore.isLoggedIn);
const tenantID = computed(() => String(route.params.tenant ?? ""));
const bookingID = computed(() => String(route.params.bookingID ?? ""));
const hookId = computed(() =>
  typeof route.query.hookId === "string" ? route.query.hookId.trim() : "",
);

/**
 * `{ view, failure }`: the failure stays a value, so it reaches the client
 * from server rendering as it is. Without either the page could not load.
 */
const {
  data: answer,
  pending,
  refresh,
} = await useAsyncData(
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

const view = computed(() => answer.value?.view ?? null);

const confirming = ref(false);
const confirmFailed = ref(false);
/** What the last click came to, as `readConfirmationOutcome` reads it. */
const outcome = ref(null);
/** The dates changed while they were confirmed; what is left still can be. */
const seriesChanged = ref(false);
/** What the page knew at the click, for when the preview is gone after it. */
const atClick = ref({ several: false, receiptExpected: false });
/** The refusal that ended the confirmation for good. */
const refusal = ref(null);

const done = computed(() => isCancellationDone(outcome.value));
/** Some dates are cancelled, others failed and can be confirmed again. */
const partial = computed(() => outcome.value !== null && !done.value);
const several = computed(() =>
  view.value ? view.value.bookings.length > 1 : atClick.value.several,
);

const state = computed(() => {
  if (done.value) return STATE.DONE;
  if (pending.value && !answer.value) return STATE.LOADING;
  const failures = [refusal.value, answer.value?.failure];
  if (
    failures.some(
      (failure) => failure?.kind === CANCELLATION_REQUEST_FAILURE.INVALID_LINK,
    )
  ) {
    return STATE.INVALID_LINK;
  }
  // Nothing left to confirm, also where the preview does not load again.
  if (refusal.value) return STATE.BLOCKED;
  if (!view.value) return STATE.LOAD_FAILED;
  return view.value.cancellable ? STATE.READY : STATE.BLOCKED;
});

/** The preview names the reason; the refusal's own only where it does not. */
const blockedReason = computed(
  () => view.value?.blockedReason ?? refusal.value?.reason ?? null,
);
/** The dates of a series each name their own reason. */
const blockedTexts = computed(() =>
  several.value
    ? {
        titleKey: "booking.cancellationConfirmation.series.noneLeftTitle",
        textKey: "booking.cancellationConfirmation.series.noneLeftText",
      }
    : blockedTextsOf(blockedReason.value),
);
const blockedHint = computed(() =>
  !several.value && blockedReason.value === BLOCKED_REASON.POLICY
    ? t("booking.cancellation.blockedDefault")
    : "",
);
const tenantLabel = computed(
  () =>
    view.value?.tenantName || t("booking.cancellationRequest.tenantFallback"),
);
const doneText = computed(() => {
  const name = atClick.value.receiptExpected ? "doneTextPriced" : "doneText";
  if (!several.value) {
    return t(`booking.cancellationConfirmation.${name}`);
  }
  const count = outcome.value.cancelled.length;
  return t(
    `booking.cancellationConfirmation.series.${name}`,
    { count },
    count,
  );
});
const partialText = computed(() => {
  const text = t("booking.cancellationConfirmation.series.partialText", {
    cancelled: outcome.value.cancelled.length,
    failed: outcome.value.failed.length,
  });
  return state.value === STATE.READY
    ? `${text} ${t("booking.cancellationConfirmation.series.partialRetry")}`
    : text;
});
const failedIds = computed(() =>
  partial.value ? outcome.value.failed.map(({ id }) => id) : [],
);
/** Below a heading that says „Storniert“ there is no reason to name. */
const outcomeGroups = computed(() =>
  [
    {
      name: "cancelled",
      dates: outcome.value.cancelled.map((booking) => ({
        ...booking,
        blockedReason: null,
      })),
    },
    {
      name: "notCancelled",
      dates: [
        ...outcome.value.failed.map((booking) => ({
          ...booking,
          reason: "failed",
        })),
        ...outcome.value.leftOut,
      ],
    },
  ].filter(({ dates }) => dates.length > 0),
);

const result = useTemplateRef("result");
const clickNotice = useTemplateRef("clickNotice");
async function focusResult() {
  await nextTick();
  (clickNotice.value ?? result.value)?.focus();
}

/**
 * Reads the preview again. Gone after a click that failed at some dates, a
 * second one at the same moment cancelled those too.
 */
async function reload() {
  await refresh();
  if (
    partial.value &&
    answer.value?.failure?.kind === CANCELLATION_REQUEST_FAILURE.INVALID_LINK
  ) {
    outcome.value = settledOutcomeOf(outcome.value);
  }
}

async function confirm() {
  if (confirming.value) return;
  confirming.value = true;
  confirmFailed.value = false;
  atClick.value = {
    several: several.value,
    receiptExpected:
      atClick.value.receiptExpected || view.value.receiptExpected,
  };
  /** The page changed: the focus goes to what it says now. */
  let changed;
  try {
    changed = await onAnswered(
      readConfirmationOutcome(
        await confirmCancellation(tenantID.value, bookingID.value, hookId.value),
      ),
    );
  } catch (error) {
    changed = await onRefused(
      resolveCancellationConfirmationFailure(error, {
        several: several.value,
      }),
    );
  } finally {
    confirming.value = false;
  }
  if (changed) focusResult();
}

/** The backend did something: what, stands at each booking of its answer. */
async function onAnswered(answeredOutcome) {
  if (!answeredOutcome?.cancelled.length) {
    confirmFailed.value = true;
    return false;
  }
  seriesChanged.value = false;
  outcome.value = answeredOutcome;
  if (isLoggedIn.value) {
    bookingStore.fetchBookings({ force: true }).catch(() => {});
  }
  if (partial.value) {
    await reload();
  }
  return true;
}

/**
 * Nothing was cancelled. Without a failure named it may be tried again, which
 * the button's side card says (`false`). Where the booking stands in the way,
 * its state has changed since the page loaded: the preview, read again, names
 * the reason, or that the request went with it. Of a series it names what is
 * left, which may still be confirmed.
 */
async function onRefused(failure) {
  if (!failure) {
    confirmFailed.value = true;
    return false;
  }
  if (failure.kind === CANCELLATION_REQUEST_FAILURE.INVALID_LINK) {
    refusal.value = failure;
    return true;
  }
  // What the click before came to is outdated; the preview names it as well.
  outcome.value = null;
  await refresh();
  if (
    failure.kind === CANCELLATION_REQUEST_FAILURE.SERIES_CHANGED ||
    (several.value && view.value)
  ) {
    seriesChanged.value = true;
  } else {
    refusal.value = failure;
  }
  return true;
}
</script>
