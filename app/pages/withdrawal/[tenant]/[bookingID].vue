<template>
  <!-- Laid out like the booking status page (`pages/checkout/status.vue`). -->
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
          {{ $t("booking.withdrawal.form.title") }}
        </h1>
        <p
          v-if="view === VIEW.FORM"
          class="mt-3 text-sm leading-6 text-gray-600 dark:text-gray-300"
        >
          {{ $t("booking.withdrawal.form.intro") }}
          {{
            details?.tenantName
              ? $t("booking.withdrawal.form.introReview", {
                  tenant: details.tenantName,
                })
              : $t("booking.withdrawal.form.introReviewNoTenant")
          }}
        </p>
      </header>

      <div class="mt-6 md:mt-8 border-t border-gray-100 dark:border-gray-800" />

      <div class="mt-6 md:mt-8">
        <!-- Loading: announced once. -->
        <div
          v-if="view === VIEW.LOADING"
          role="status"
          class="flex min-h-[18rem] flex-col items-center justify-center rounded-2xl bg-gray-50 p-6 text-center dark:bg-gray-900/60"
        >
          <UIcon
            name="i-lucide-loader-2"
            class="h-10 w-10 animate-spin text-primary-500"
          />
          <p class="mt-4 text-sm text-gray-600 dark:text-gray-300">
            {{ $t("booking.withdrawal.form.loading") }}
          </p>
        </div>

        <div
          v-else-if="view === VIEW.INVALID_LINK"
          role="alert"
          class="max-w-3xl rounded-2xl bg-red-50 p-6 dark:bg-red-950/30"
        >
          <h2 class="text-lg font-semibold text-red-900 dark:text-red-100">
            {{ $t("booking.withdrawal.form.invalidLinkTitle") }}
          </h2>
          <p class="mt-2 text-sm leading-6 text-red-800 dark:text-red-200">
            {{ $t("booking.withdrawal.form.invalidLinkText") }}
          </p>
          <div class="mt-5">
            <UButton color="primary" variant="soft" :to="invalidLinkAction.to">
              {{ invalidLinkAction.label }}
            </UButton>
          </div>
        </div>

        <div
          v-else-if="view === VIEW.NOT_OFFERED"
          role="alert"
          class="max-w-3xl rounded-2xl bg-amber-50 p-6 dark:bg-amber-950/20"
        >
          <h2 class="text-lg font-semibold text-amber-900 dark:text-amber-100">
            {{ $t("booking.withdrawal.form.notOfferedTitle") }}
          </h2>
          <p class="mt-2 text-sm leading-6 text-amber-900 dark:text-amber-100">
            {{ $t("booking.withdrawal.form.notOfferedText") }}
          </p>
        </div>

        <div
          v-else-if="view === VIEW.LOAD_FAILED"
          role="alert"
          class="max-w-3xl rounded-2xl bg-red-50 p-6 dark:bg-red-950/30"
        >
          <h2 class="text-lg font-semibold text-red-900 dark:text-red-100">
            {{ $t("booking.withdrawal.form.loadFailedTitle") }}
          </h2>
          <p class="mt-2 text-sm leading-6 text-red-800 dark:text-red-200">
            {{ $t("booking.withdrawal.form.loadFailedText") }}
          </p>
          <div class="mt-5">
            <UButton
              color="primary"
              variant="soft"
              icon="i-lucide-refresh-cw"
              @click="reload"
            >
              {{ $t("booking.withdrawal.form.retry") }}
            </UButton>
          </div>
        </div>

        <WithdrawalRequestStatus
          v-else-if="view === VIEW.OPEN"
          ref="status"
          :request="openRequest"
          :details="details"
          :just-sent="justSent"
          :show-bookings-link="isLoggedIn"
        />

        <WithdrawalRequestForm
          v-else-if="view === VIEW.FORM"
          :details="details"
          :token="token"
          @sent="onSent"
          @failed="onFailed"
        />
      </div>
    </div>
  </main>
</template>

<script setup>
import WithdrawalRequestForm from "~/components/withdrawal/WithdrawalRequestForm.vue";
import WithdrawalRequestStatus from "~/components/withdrawal/WithdrawalRequestStatus.vue";
import { useBookings } from "~/composables/api/useBookings.js";
import {
  WITHDRAWAL_FAILURE,
  readWithdrawalForm,
  resolveWithdrawalFailure,
} from "~/utils/bookingWithdrawal.js";
import { useAuthStore } from "~~/stores/auth.js";
import { useBookingStore } from "~~/stores/bookings.js";

/**
 * The withdrawal form of a booking. Guests come
 * from the link in the booking mails, which carries a token signed by the
 * backend; signed-in customers come from their bookings without one. The
 * backend checks either when the form loads and when it is sent.
 *
 * The tenant's parameter is `tenant`, not `tenantID`: the latter would put
 * the page into a tenant's context, whose navigation carries the query - and
 * with it the token - on to its links.
 */

definePageMeta({
  layout: "checkout",
});

const VIEW = Object.freeze({
  LOADING: "loading",
  INVALID_LINK: "invalidLink",
  NOT_OFFERED: "notOffered",
  LOAD_FAILED: "loadFailed",
  OPEN: "open",
  FORM: "form",
});

const { t } = useI18n();
usePageTitle(() => t("meta.pages.withdrawal"));
// The token in the address is the customer's key to this booking: no
// referrer carries it on, and search engines leave the page out.
useHead({
  meta: [
    { name: "referrer", content: "no-referrer" },
    { name: "robots", content: "noindex, nofollow" },
  ],
});

const route = useRoute();
const authStore = useAuthStore();
const bookingStore = useBookingStore();
const { getWithdrawalForm } = useBookings();

const isLoggedIn = computed(() => authStore.isLoggedIn);
const tenantID = computed(() => String(route.params.tenant ?? ""));
const bookingID = computed(() => String(route.params.bookingID ?? ""));
const token = computed(() =>
  typeof route.query.token === "string" ? route.query.token.trim() : "",
);

/**
 * `{ details }` or `{ failure }`: the failure stays a value, so it reaches
 * the client from server rendering as it is.
 */
const {
  data: answer,
  pending,
  refresh,
} = await useAsyncData(
  () => `withdrawal-form:${tenantID.value}:${bookingID.value}`,
  async () => {
    try {
      const data = await getWithdrawalForm(
        tenantID.value,
        bookingID.value,
        token.value,
      );
      const details = readWithdrawalForm(data);
      return details
        ? { details, failure: null }
        : { details: null, failure: WITHDRAWAL_FAILURE.INVALID_LINK };
    } catch (error) {
      return {
        details: null,
        failure: resolveWithdrawalFailure(error)?.kind ?? "loadFailed",
      };
    }
  },
);

/** Set by the form: sent just now, or ended by the backend's answer. */
const sentRequest = ref(null);
const formFailure = ref(null);
const justSent = computed(() => sentRequest.value !== null);

const details = computed(() => answer.value?.details ?? null);
const openRequest = computed(
  () => sentRequest.value ?? details.value?.openRequest ?? null,
);

const view = computed(() => {
  if (pending.value && !answer.value) return VIEW.LOADING;
  if (openRequest.value) return VIEW.OPEN;
  const failure = formFailure.value ?? answer.value?.failure;
  switch (failure) {
    case null:
    case undefined:
      break;
    case WITHDRAWAL_FAILURE.INVALID_LINK:
      return VIEW.INVALID_LINK;
    case WITHDRAWAL_FAILURE.NOT_OFFERED:
      return VIEW.NOT_OFFERED;
    default:
      return VIEW.LOAD_FAILED;
  }
  if (!details.value) return VIEW.LOAD_FAILED;
  return details.value.withdrawalOffered ? VIEW.FORM : VIEW.NOT_OFFERED;
});

const invalidLinkAction = computed(() =>
  isLoggedIn.value
    ? {
        label: t("booking.withdrawal.status.toBookings"),
        to: "/account/bookings",
      }
    : {
        label: t("booking.withdrawal.form.login"),
        to: `/login?redirect=${encodeURIComponent(route.path)}`,
      },
);

const status = useTemplateRef("status");

async function onSent(request) {
  sentRequest.value = request;
  await nextTick();
  status.value?.focus();
  if (isLoggedIn.value) {
    // The booking list shows the open request from now on.
    bookingStore.fetchBookings({ force: true }).catch(() => {});
  }
}

async function onFailed(kind) {
  if (kind === WITHDRAWAL_FAILURE.ALREADY_OPEN) {
    // Sent meanwhile, perhaps in another tab: the backend's state shows.
    await reload();
    await nextTick();
    status.value?.focus();
    return;
  }
  formFailure.value = kind;
}

async function reload() {
  formFailure.value = null;
  await refresh();
}
</script>
