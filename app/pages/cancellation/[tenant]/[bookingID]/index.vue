<template>
  <CancellationPage
    :title="$t('booking.cancellation.title')"
    :intro="
      state === STATE.FORM ? $t('booking.cancellationRequest.intro') : ''
    "
    :loading="state === STATE.LOADING"
    :loading-text="$t('booking.cancellationRequest.loading')"
    :busy="pending"
  >
    <CancellationInvalidLink
      v-if="state === STATE.INVALID_LINK"
      ref="result"
      :tenant-id="tenantID"
      :booking-id="bookingID"
    />

    <CancellationNotice
      v-else-if="state === STATE.LOAD_FAILED"
      ref="result"
      :title="$t('booking.cancellationRequest.loadFailedTitle')"
      :text="
        $t(
          changed
            ? 'booking.cancellationRequest.seriesChanged.unread'
            : 'booking.cancellationRequest.loadFailedText',
        )
      "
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

    <CancellationOutcome
      v-else-if="state === STATE.SENT"
      ref="result"
      :badge="$t('booking.cancellationRequest.sentBadge')"
      :title="$t('booking.cancellationRequest.sentTitle')"
      :booking-id="sent.covers === 'series' ? '' : bookingID"
    >
      <p>
        {{
          sent.covers === "series"
            ? $t("booking.cancellationRequest.sentTextSeries", {
                count: sent.dates.length,
              })
            : $t("booking.cancellationRequest.sentText")
        }}
      </p>
      <p v-if="sent.openRequest">{{ $t(REPLACED_KEYS[sent.covers]) }}</p>
      <template v-if="sent.covers === 'series'" #dates>
        <CancellationDateList
          name="sent"
          :heading="
            $t('booking.cancellationRequest.scope.datesHeading', {
              count: sent.dates.length,
            })
          "
          :dates="sent.dates"
        />
      </template>
    </CancellationOutcome>

    <div v-else class="flex flex-col gap-6">
      <CancellationNotice
        v-if="changedTexts"
        ref="changedNotice"
        tone="warning"
        :title="$t(changedTexts.titleKey)"
        :text="$t(changedTexts.textKey)"
      />
      <!-- Also above the form, where the rest of the series is left. -->
      <CancellationNotice
        v-if="!view.cancellable"
        ref="result"
        tone="warning"
        :title="$t(blockedTexts.titleKey)"
        :text="$t(blockedTexts.textKey, { tenant: tenantLabel })"
        :hint="blockedHint"
      />

      <CancellationBookingCard
        v-if="state === STATE.BLOCKED"
        class="max-w-3xl"
        :booking="view.booking"
        :tenant-name="view.tenantName"
      />
      <CancellationRequestForm
        v-else
        v-model:form="form"
        v-model:scope="scope"
        :view="view"
        :token="token"
        :tenant-id="tenantID"
        :reloading="pending"
        @sent="onSent"
        @failed="onFailed"
      />
    </div>
  </CancellationPage>
</template>

<script setup>
import CancellationBookingCard from "~/components/cancellation/CancellationBookingCard.vue";
import CancellationDateList from "~/components/cancellation/CancellationDateList.vue";
import CancellationInvalidLink from "~/components/cancellation/CancellationInvalidLink.vue";
import CancellationNotice from "~/components/cancellation/CancellationNotice.vue";
import CancellationOutcome from "~/components/cancellation/CancellationOutcome.vue";
import CancellationPage from "~/components/cancellation/CancellationPage.vue";
import CancellationRequestForm from "~/components/cancellation/CancellationRequestForm.vue";
import { useBookings } from "~/composables/api/useBookings.js";
import {
  BLOCKED_REASON,
  CANCELLATION_REQUEST_FAILURE,
  CANCELLATION_SCOPE,
  blockedTextsOf,
  offeredScopesOf,
  readCancellationView,
  resolveCancellationRequestFailure,
  standingRefusalOf,
} from "~/utils/bookingCancellationRequest.js";
import { emptyCancellationForm } from "~/utils/cancellationForm.js";
import { useAuthStore } from "~~/stores/auth.js";
import { useBookingStore } from "~~/stores/bookings.js";

/**
 * The cancellation page of the link in the booking mails. The link's token,
 * signed by the backend, stands in for the sign-in, for guests and customers
 * with an account alike: both send a cancellation request, which a second
 * mail confirms. At a date of a series the request may take the whole series,
 * where the backend offers it. The direct cancellation stays in the account.
 *
 * The tenant's parameter is `tenant`, not `tenantID`: the latter would put
 * the page into a tenant's context, whose navigation carries the query on to
 * its links. The token stays out of them besides (`utils/addressKey.js`).
 */

definePageMeta({
  layout: "checkout",
});

const STATE = Object.freeze({
  LOADING: "loading",
  INVALID_LINK: "invalidLink",
  LOAD_FAILED: "loadFailed",
  BLOCKED: "blocked",
  SENT: "sent",
  FORM: "form",
});

const { t } = useI18n();
usePageTitle(() => t("meta.pages.cancellation"));
// The token in the address is the key to this booking: no referrer carries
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
const { getCancellationView } = useBookings();

const isLoggedIn = computed(() => authStore.isLoggedIn);
const tenantID = computed(() => String(route.params.tenant ?? ""));
const bookingID = computed(() => String(route.params.bookingID ?? ""));
const token = computed(() =>
  typeof route.query.token === "string" ? route.query.token.trim() : "",
);

/**
 * `{ view }` or `{ failure }`: the failure stays a value, so it reaches the
 * client from server rendering as it is.
 */
const {
  data: answer,
  pending,
  refresh,
} = await useAsyncData(
  () => `cancellation-view:${tenantID.value}:${bookingID.value}`,
  async () => {
    try {
      const view = readCancellationView(
        await getCancellationView(
          tenantID.value,
          bookingID.value,
          token.value,
        ),
      );
      return { view, failure: view ? null : STATE.LOAD_FAILED };
    } catch (error) {
      const kind = resolveCancellationRequestFailure(error)?.kind;
      return {
        view: null,
        failure:
          kind === CANCELLATION_REQUEST_FAILURE.INVALID_LINK
            ? STATE.INVALID_LINK
            : STATE.LOAD_FAILED,
      };
    }
  },
);

/** What the customer filled in: it stays through a reload of the view. */
const form = ref(emptyCancellationForm());
const scope = ref(CANCELLATION_SCOPE.BOOKING);

/** What was sent, as `cancellationChoiceOf` names it. */
const sent = ref(null);
/** The refusal of a request for this booking. */
const refusal = ref(null);
/**
 * The scope of the last request where it was refused, though the view names
 * what can still be cancelled.
 */
const changed = ref(null);

/** What an earlier request was replaced at. */
const REPLACED_KEYS = {
  booking: "booking.cancellationRequest.sentReplaced",
  date: "booking.cancellationRequest.sentReplacedDate",
  series: "booking.cancellationRequest.sentReplacedSeries",
};

/** A refusal for good counts, also where the view does not name it. */
const view = computed(() => {
  const read = answer.value?.view ?? null;
  return read && refusal.value ? { ...read, cancellable: false } : read;
});

const state = computed(() => {
  if (sent.value) return STATE.SENT;
  if (pending.value && !answer.value) return STATE.LOADING;
  if (answer.value?.failure) return answer.value.failure;
  if (!view.value) return STATE.LOAD_FAILED;
  if (refusal.value?.kind === CANCELLATION_REQUEST_FAILURE.INVALID_LINK) {
    return STATE.INVALID_LINK;
  }
  return offeredScopesOf(view.value).length > 0 ? STATE.FORM : STATE.BLOCKED;
});

/** The view names the reason; the refusal's own only where it does not. */
const blockedReason = computed(
  () => view.value?.blockedReason ?? refusal.value?.reason ?? null,
);
const blockedTexts = computed(() => blockedTextsOf(blockedReason.value));
const blockedHint = computed(() =>
  blockedReason.value === BLOCKED_REASON.POLICY
    ? view.value?.contactHint || t("booking.cancellation.blockedDefault")
    : "",
);
/** What changed since the page loaded, and what is left to cancel by now. */
const changedTexts = computed(() => {
  if (!changed.value) return null;
  if (changed.value === CANCELLATION_SCOPE.BOOKING) {
    return {
      titleKey: "booking.cancellationRequest.changedTitle",
      textKey: "booking.cancellationRequest.changedText",
    };
  }
  const key = "booking.cancellationRequest.seriesChanged";
  const left = view.value?.cancellable ? "dateLeft" : "nothingLeft";
  return {
    titleKey: `${key}.title`,
    textKey: `${key}.${view.value?.series?.offered ? "offered" : left}`,
  };
});
const tenantLabel = computed(
  () =>
    view.value?.tenantName || t("booking.cancellationRequest.tenantFallback"),
);

const result = useTemplateRef("result");
const changedNotice = useTemplateRef("changedNotice");
async function focusResult() {
  await nextTick();
  (changedNotice.value ?? result.value)?.focus();
}

async function onSent(choice) {
  sent.value = choice;
  focusResult();
  if (isLoggedIn.value) {
    // The booking list shows the open request from now on.
    bookingStore.fetchBookings({ force: true }).catch(() => {});
  }
}

/**
 * The backend refused the request. Where the booking or the series stands in
 * the way, its state has changed since the page loaded: the view, read again,
 * names the reason and the tenant's hint, or what is left to cancel.
 */
async function onFailed(failure) {
  const series = failure.kind === CANCELLATION_REQUEST_FAILURE.SERIES_CHANGED;
  if (series || failure.kind === CANCELLATION_REQUEST_FAILURE.BLOCKED) {
    await refresh();
  }
  refusal.value = standingRefusalOf(failure, answer.value?.view);
  changed.value = refusal.value
    ? null
    : series
      ? CANCELLATION_SCOPE.SERIES
      : CANCELLATION_SCOPE.BOOKING;
  focusResult();
}

async function reload() {
  refusal.value = null;
  await refresh();
}
</script>
