<template>
  <!-- Laid out like the withdrawal form (`pages/withdrawal/…`). -->
  <main
    id="main-content"
    class="min-h-screen bg-white dark:bg-gray-950"
    :aria-busy="pending ? 'true' : 'false'"
  >
    <div class="container py-8 lg:py-10">
      <header class="max-w-3xl">
        <h1
          class="text-2xl md:text-3xl font-bold text-gray-900 dark:text-white"
        >
          {{ $t("booking.cancellation.title") }}
        </h1>
        <p
          v-if="state === STATE.FORM"
          class="mt-3 text-sm leading-6 text-gray-600 dark:text-gray-300"
        >
          {{ $t("booking.cancellationRequest.intro") }}
        </p>
      </header>

      <div class="mt-6 md:mt-8 border-t border-gray-100 dark:border-gray-800" />

      <div class="mt-6 md:mt-8">
        <!-- Loading: announced once. -->
        <div
          v-if="state === STATE.LOADING"
          role="status"
          class="flex min-h-[18rem] flex-col items-center justify-center rounded-2xl bg-gray-50 p-6 text-center dark:bg-gray-900/60"
        >
          <UIcon
            name="i-lucide-loader-2"
            class="h-10 w-10 animate-spin text-primary-500"
          />
          <p class="mt-4 text-sm text-gray-600 dark:text-gray-300">
            {{ $t("booking.cancellationRequest.loading") }}
          </p>
        </div>

        <CancellationNotice
          v-else-if="state === STATE.INVALID_LINK"
          ref="result"
          :title="$t('booking.cancellationRequest.invalidLinkTitle')"
          :text="$t('booking.cancellationRequest.invalidLinkText')"
        >
          <UButton
            color="primary"
            variant="soft"
            :to="isLoggedIn ? BOOKINGS_PATH : loginPath"
          >
            {{
              isLoggedIn
                ? $t("booking.cancellationRequest.toBookings")
                : $t("booking.cancellationRequest.login")
            }}
          </UButton>
        </CancellationNotice>

        <CancellationNotice
          v-else-if="state === STATE.LOAD_FAILED"
          ref="result"
          :title="$t('booking.cancellationRequest.loadFailedTitle')"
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

        <div v-else-if="state === STATE.BLOCKED" class="flex flex-col gap-6">
          <CancellationNotice
            ref="result"
            tone="warning"
            :title="$t(blockedTexts.titleKey)"
            :text="$t(blockedTexts.textKey, { tenant: tenantLabel })"
            :hint="blockedHint"
          />
          <CancellationBookingCard
            v-if="view"
            class="max-w-3xl"
            :booking="view.booking"
            :tenant-name="view.tenantName"
          />
        </div>

        <CancellationOutcome
          v-else-if="state === STATE.SENT"
          ref="result"
          :badge="$t('booking.cancellationRequest.sentBadge')"
          :title="$t('booking.cancellationRequest.sentTitle')"
          :booking-id="bookingID"
        >
          <p>{{ $t("booking.cancellationRequest.sentText") }}</p>
          <p v-if="view?.openRequest">
            {{ $t("booking.cancellationRequest.sentReplaced") }}
          </p>
        </CancellationOutcome>

        <CancellationRequestForm
          v-else
          :view="view"
          :token="token"
          :tenant-id="tenantID"
          @sent="onSent"
          @failed="onFailed"
        />
      </div>
    </div>
  </main>
</template>

<script setup>
import CancellationBookingCard from "~/components/cancellation/CancellationBookingCard.vue";
import CancellationNotice from "~/components/cancellation/CancellationNotice.vue";
import CancellationOutcome from "~/components/cancellation/CancellationOutcome.vue";
import CancellationRequestForm from "~/components/cancellation/CancellationRequestForm.vue";
import { useBookings } from "~/composables/api/useBookings.js";
import {
  BLOCKED_REASON,
  CANCELLATION_REQUEST_FAILURE,
  blockedTextsOf,
  readCancellationView,
  resolveCancellationRequestFailure,
} from "~/utils/bookingCancellationRequest.js";
import { useAuthStore } from "~~/stores/auth.js";
import { useBookingStore } from "~~/stores/bookings.js";

/**
 * The cancellation page of the link in the booking mails. The link's token,
 * signed by the backend, stands in for the sign-in, for guests and customers
 * with an account alike: both send a cancellation request, which a second
 * mail confirms. The direct cancellation stays in the account.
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

const BOOKINGS_PATH = "/account/bookings";
const loginPath = `/login?redirect=${encodeURIComponent(BOOKINGS_PATH)}`;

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

const sent = ref(false);
/** The refusal that ended the form. */
const refusal = ref(null);

const view = computed(() => answer.value?.view ?? null);

const state = computed(() => {
  if (sent.value) return STATE.SENT;
  if (pending.value && !answer.value) return STATE.LOADING;
  if (answer.value?.failure) return answer.value.failure;
  if (!view.value) return STATE.LOAD_FAILED;
  if (refusal.value?.kind === CANCELLATION_REQUEST_FAILURE.INVALID_LINK) {
    return STATE.INVALID_LINK;
  }
  return refusal.value || !view.value.cancellable ? STATE.BLOCKED : STATE.FORM;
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
const tenantLabel = computed(
  () =>
    view.value?.tenantName || t("booking.cancellationRequest.tenantFallback"),
);

const result = useTemplateRef("result");
async function focusResult() {
  await nextTick();
  result.value?.focus();
}

async function onSent() {
  sent.value = true;
  focusResult();
  if (isLoggedIn.value) {
    // The booking list shows the open request from now on.
    bookingStore.fetchBookings({ force: true }).catch(() => {});
  }
}

/**
 * The backend refused the request for good. Where the booking stands in the
 * way, its state has changed since the page loaded: the view, read again,
 * names the reason and the tenant's hint.
 */
async function onFailed(failure) {
  if (failure.kind === CANCELLATION_REQUEST_FAILURE.BLOCKED) {
    await refresh();
  }
  refusal.value = failure;
  focusResult();
}

async function reload() {
  refusal.value = null;
  await refresh();
}
</script>
