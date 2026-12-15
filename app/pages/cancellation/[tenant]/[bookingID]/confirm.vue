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

    <CancellationConfirmed
      v-else-if="state === STATE.DONE"
      ref="result"
      :outcome="outcome"
      :several="several"
      :receipt-expected="receiptExpected"
      :booking-id="bookingID"
    />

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
        v-else-if="changed && state === STATE.READY"
        ref="clickNotice"
        tone="warning"
        :title="
          $t(
            several
              ? 'booking.cancellationConfirmation.series.changedTitle'
              : 'booking.cancellationConfirmation.changedTitle',
          )
        "
        :text="$t('booking.cancellationConfirmation.changedText')"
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
          :groups="outcomeGroupsOf(outcome)"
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
          v-if="several && view"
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
        @confirm="onConfirm"
      />
    </div>
  </CancellationPage>
</template>

<script setup>
import CancellationBookingCard from "~/components/cancellation/CancellationBookingCard.vue";
import CancellationConfirmation from "~/components/cancellation/CancellationConfirmation.vue";
import CancellationConfirmed from "~/components/cancellation/CancellationConfirmed.vue";
import CancellationNotice from "~/components/cancellation/CancellationNotice.vue";
import CancellationPage from "~/components/cancellation/CancellationPage.vue";
import CancellationSeriesCard from "~/components/cancellation/CancellationSeriesCard.vue";
import {
  CONFIRMATION_STATE as STATE,
  useCancellationConfirmation,
} from "~/composables/useCancellationConfirmation.js";
import { outcomeGroupsOf } from "~/utils/bookingCancellationConfirmation.js";
import {
  BLOCKED_REASON,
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

const { t } = useI18n();
usePageTitle(() => t("meta.pages.cancellationConfirmation"));
useSignedLinkHead();

const route = useRoute();
const authStore = useAuthStore();
const bookingStore = useBookingStore();

const isLoggedIn = computed(() => authStore.isLoggedIn);
const tenantID = computed(() => String(route.params.tenant ?? ""));
const bookingID = computed(() => String(route.params.bookingID ?? ""));
const hookId = computed(() =>
  typeof route.query.hookId === "string" ? route.query.hookId.trim() : "",
);

const {
  loaded,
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
} = useCancellationConfirmation({ tenantID, bookingID, hookId });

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
    ? view.value?.bookings[0].contactHint ||
      t("booking.cancellation.blockedDefault")
    : "",
);
const tenantLabel = computed(
  () =>
    view.value?.tenantName || t("booking.cancellationRequest.tenantFallback"),
);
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

const result = useTemplateRef("result");
const clickNotice = useTemplateRef("clickNotice");

async function onConfirm() {
  if (!(await confirm())) return;
  if (outcome.value && isLoggedIn.value) {
    bookingStore.fetchBookings({ force: true }).catch(() => {});
  }
  // The page says something new: the focus goes there.
  await nextTick();
  (clickNotice.value ?? result.value)?.focus();
}

await loaded;
</script>
