<template>
  <!--
    The payment link of a booking awaiting its online payment. The link is
    asked for at the click, fresh, as a provider's link can expire; the
    browser then leaves for the provider's payment page and comes back to
    the checkout status. A date of a series pays every open date of the
    series together, as the checkout does.
  -->
  <div
    v-if="offered"
    class="flex flex-col gap-3 md:flex-row md:items-center md:justify-between"
  >
    <p :id="hintId" class="text-sm">
      {{
        booking.series
          ? $t("booking.paymentLink.seriesHint")
          : $t("booking.paymentLink.hint")
      }}
    </p>
    <UButton
      icon="i-lucide-credit-card"
      class="self-start md:self-auto shrink-0"
      :loading="starting"
      :disabled="refreshing"
      :aria-describedby="hintId"
      data-test="booking-pay-now"
      @click="pay"
    >
      {{ $t("booking.paymentLink.action") }}
    </UButton>
  </div>
  <!-- Present from the start, so screen readers announce what appears. -->
  <p role="status" class="sr-only">
    {{ starting ? $t("booking.paymentLink.redirecting") : "" }}
  </p>
  <div role="alert" aria-atomic="true">
    <UAlert
      v-if="failureKey"
      class="mt-3"
      color="error"
      variant="soft"
      icon="i-lucide-circle-x"
      :title="$t('booking.paymentLink.failedTitle')"
      :description="$t(failureKey)"
    />
    <UAlert
      v-if="refreshFailed"
      class="mt-3"
      color="warning"
      variant="soft"
      icon="i-lucide-triangle-alert"
      :description="$t('booking.paymentLink.refreshFailed')"
    />
  </div>
</template>

<script setup>
import { useBookings } from "~/composables/api/useBookings.js";
import { useBookingStore } from "~~/stores/bookings.js";
import {
  isStaleStateFailure,
  offersPaymentLink,
  paymentLinkFailureKey,
} from "~/utils/bookingPaymentLink.js";

const props = defineProps({
  booking: {
    type: Object,
    required: true,
  },
});

const { startPayment } = useBookings();
const bookingStore = useBookingStore();

const hintId = useId();
const offered = computed(() => offersPaymentLink(props.booking));
const starting = ref(false);
const failureKey = ref(null);
const refreshing = ref(false);
const refreshFailed = ref(false);

// The bookings as the backend has them now: the button goes once the
// booking is paid or no longer payable. A failed load keeps the page and
// says that what it shows may be out of date.
async function refreshBookings() {
  refreshing.value = true;
  try {
    const { error } = await bookingStore.refreshBookings();
    refreshFailed.value = Boolean(error);
  } finally {
    refreshing.value = false;
  }
}

// Back from the provider's page out of the back-forward cache, the button
// would still spin, and the booking may be paid by now. It is offered again
// only once the bookings are loaded anew. A payment page that stays open
// can still be paid; the backend does not void it.
function resetOnReturn(event) {
  if (event.persisted) {
    starting.value = false;
    refreshBookings();
  }
}
// Left before the link came (Back during the request): no redirect then.
let mounted = false;
onMounted(() => {
  mounted = true;
  window.addEventListener("pageshow", resetOnReturn);
});
onBeforeUnmount(() => {
  mounted = false;
  window.removeEventListener("pageshow", resetOnReturn);
});

async function pay() {
  if (starting.value || refreshing.value) return;
  starting.value = true;
  failureKey.value = null;
  refreshFailed.value = false;
  try {
    // The series the page names, so the click pays what the hint said.
    const url = await startPayment(props.booking.tenantId, props.booking.id, {
      seriesId: props.booking.series?.id ?? null,
    });
    if (!url) {
      throw new Error("No payment link");
    }
    if (!mounted) return;
    // Stays busy: the page is left.
    window.location.assign(url);
  } catch (error) {
    failureKey.value = paymentLinkFailureKey(error);
    starting.value = false;
    if (isStaleStateFailure(failureKey.value)) {
      await refreshBookings();
    }
  }
}
</script>
