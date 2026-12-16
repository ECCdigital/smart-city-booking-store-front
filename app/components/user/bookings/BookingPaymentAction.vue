<template>
  <!--
    The payment link of a booking awaiting its online payment. The link is
    asked for at the click, fresh, as a provider's link can expire; the
    browser then leaves for the provider's payment page and comes back to
    the checkout status.
  -->
  <div
    v-if="offered"
    class="flex flex-col gap-3 md:flex-row md:items-center md:justify-between"
  >
    <p :id="hintId" class="text-sm">
      {{ $t("booking.paymentLink.hint") }}
    </p>
    <UButton
      icon="i-lucide-credit-card"
      class="self-start md:self-auto shrink-0"
      :loading="starting"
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
  </div>
</template>

<script setup>
import { useBookings } from "~/composables/api/useBookings.js";
import {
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

const hintId = useId();
const offered = computed(() => offersPaymentLink(props.booking));
const starting = ref(false);
const failureKey = ref(null);

// Back from the provider's page out of the back-forward cache, the button
// would still spin.
function resetOnReturn(event) {
  if (event.persisted) {
    starting.value = false;
  }
}
onMounted(() => window.addEventListener("pageshow", resetOnReturn));
onBeforeUnmount(() => window.removeEventListener("pageshow", resetOnReturn));

async function pay() {
  if (starting.value) return;
  starting.value = true;
  failureKey.value = null;
  try {
    const url = await startPayment(props.booking.tenantId, props.booking.id);
    if (!url) {
      throw new Error("No payment link");
    }
    // Stays busy: the page is left.
    window.location.assign(url);
  } catch (error) {
    failureKey.value = paymentLinkFailureKey(error);
    starting.value = false;
  }
}
</script>
