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

    <CancellationNotice
      v-else-if="state === STATE.LOAD_FAILED"
      ref="result"
      :title="$t('booking.cancellationConfirmation.loadFailedTitle')"
      :text="$t('booking.cancellationRequest.loadFailedText')"
    >
      <UButton
        color="primary"
        variant="soft"
        icon="i-lucide-refresh-cw"
        :loading="pending"
        @click="refresh()"
      >
        {{ $t("booking.cancellationRequest.retry") }}
      </UButton>
    </CancellationNotice>

    <div v-else-if="state === STATE.BLOCKED" class="flex flex-col gap-6">
      <CancellationNotice
        ref="result"
        tone="warning"
        :title="$t(blockedTexts.titleKey)"
        :text="$t(blockedTexts.textKey, { tenant: tenantLabel })"
        :hint="blockedHint"
      />
      <CancellationBookingCard
        v-for="booking in view?.bookings ?? []"
        :key="booking.id"
        class="max-w-3xl"
        :booking="booking"
        :tenant-name="view.tenantName"
      />
    </div>

    <CancellationOutcome
      v-else-if="state === STATE.DONE"
      ref="result"
      tone="done"
      :badge="$t('booking.cancellationConfirmation.doneBadge')"
      :title="$t('booking.cancellationConfirmation.doneTitle')"
      :booking-id="bookingID"
    >
      <p>{{ $t(doneTextKey) }}</p>
    </CancellationOutcome>

    <CancellationConfirmation
      v-else
      :view="view"
      :tenant-name="tenantLabel"
      :confirming="confirming"
      :failed="confirmFailed"
      @confirm="confirm"
    />
  </CancellationPage>
</template>

<script setup>
import CancellationBookingCard from "~/components/cancellation/CancellationBookingCard.vue";
import CancellationConfirmation from "~/components/cancellation/CancellationConfirmation.vue";
import CancellationNotice from "~/components/cancellation/CancellationNotice.vue";
import CancellationOutcome from "~/components/cancellation/CancellationOutcome.vue";
import CancellationPage from "~/components/cancellation/CancellationPage.vue";
import { useBookings } from "~/composables/api/useBookings.js";
import {
  isCancellationDone,
  readCancellationConfirmation,
  resolveCancellationConfirmationFailure,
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
const done = ref(false);
/** The refusal that ended the confirmation for good. */
const refusal = ref(null);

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
const blockedTexts = computed(() => blockedTextsOf(blockedReason.value));
const blockedHint = computed(() =>
  blockedReason.value === BLOCKED_REASON.POLICY
    ? t("booking.cancellation.blockedDefault")
    : "",
);
const tenantLabel = computed(
  () =>
    view.value?.tenantName || t("booking.cancellationRequest.tenantFallback"),
);
/** A free booking has no cancellation receipt. */
const doneTextKey = computed(() =>
  view.value?.refundPreview?.originalAmountEur > 0
    ? "booking.cancellationConfirmation.doneTextPriced"
    : "booking.cancellationConfirmation.doneText",
);

const result = useTemplateRef("result");
async function focusResult() {
  await nextTick();
  result.value?.focus();
}

async function confirm() {
  if (confirming.value) return;
  confirming.value = true;
  confirmFailed.value = false;
  try {
    const answered = await confirmCancellation(
      tenantID.value,
      bookingID.value,
      hookId.value,
    );
    if (isCancellationDone(answered)) {
      done.value = true;
    } else {
      confirmFailed.value = true;
    }
  } catch (error) {
    await onRefused(resolveCancellationConfirmationFailure(error));
  } finally {
    confirming.value = false;
  }

  if (done.value && isLoggedIn.value) {
    bookingStore.fetchBookings({ force: true }).catch(() => {});
  }
  if (done.value || refusal.value) focusResult();
}

/**
 * Without a failure named it may be tried again. Where the booking stands in
 * the way, its state has changed since the page loaded: the preview, read
 * again, names the reason, or that the request went with it.
 */
async function onRefused(failure) {
  if (!failure) {
    confirmFailed.value = true;
    return;
  }
  if (failure.kind === CANCELLATION_REQUEST_FAILURE.BLOCKED) {
    await refresh();
  }
  refusal.value = failure;
}
</script>
