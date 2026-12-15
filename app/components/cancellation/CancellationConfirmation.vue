<template>
  <div class="grid gap-4 md:gap-10 lg:grid-cols-[minmax(0,1fr)_18rem]">
    <div class="flex min-w-0 flex-col gap-4 md:gap-6">
      <CancellationSeriesCard
        v-if="several"
        :groups="groups"
        :tenant-name="view.tenantName"
      />
      <CancellationBookingCard
        v-else
        :booking="view.bookings[0]"
        :tenant-name="view.tenantName"
      />

      <section
        :aria-labelledby="amountHeadingId"
        class="rounded-md bg-gray-50 p-6 dark:bg-gray-900/60 md:p-8"
      >
        <h2
          :id="amountHeadingId"
          class="mb-4 text-lg font-semibold text-gray-900 dark:text-white"
        >
          {{ $t("booking.cancellationConfirmation.amountHeading") }}
        </h2>
        <!-- Two where paid and unpaid dates are cancelled together. -->
        <div v-if="view.refunds.length > 0" class="flex flex-col gap-6">
          <div v-for="refund in view.refunds" :key="String(refund.paid)">
            <h3
              v-if="view.refunds.length > 1"
              class="mb-2 text-sm font-semibold text-gray-900 dark:text-white"
            >
              {{
                $t(
                  refund.paid
                    ? "booking.cancellationConfirmation.paidDates"
                    : "booking.cancellationConfirmation.unpaidDates",
                )
              }}
            </h3>
            <CancellationRefundSummary
              :preview="refund.preview"
              :paid="refund.paid"
              :several="refund.several"
              :tenant-name="tenantName"
              :note="
                view.receiptExpected
                  ? $t('booking.cancellation.finalAmountReceipt')
                  : ''
              "
            />
          </div>
        </div>
        <p v-else class="text-sm text-gray-700 dark:text-gray-200">
          {{ $t("booking.cancellationRequest.previewMissing") }}
        </p>
      </section>
    </div>

    <aside class="lg:sticky lg:top-6 lg:self-start">
      <div
        class="flex flex-col gap-3 rounded-lg bg-gray-50 px-5 py-6 dark:bg-gray-900/60"
      >
        <!-- Announced as soon as it appears. -->
        <div role="alert" aria-atomic="true">
          <UAlert
            v-if="failed"
            color="error"
            variant="soft"
            icon="i-lucide-circle-x"
            :title="
              $t(
                several
                  ? 'booking.cancellationConfirmation.series.failedTitle'
                  : 'booking.cancellation.failedTitle',
              )
            "
            :description="$t('booking.cancellation.failedText')"
            :ui="ERROR_ALERT_UI"
          />
        </div>

        <p :id="submitHintId" class="text-sm text-gray-600 dark:text-gray-300">
          {{ $t("booking.cancellationConfirmation.submitHint") }}
        </p>
        <UButton
          :aria-describedby="submitHintId"
          color="error"
          block
          :loading="confirming"
          @click="emit('confirm')"
        >
          {{ $t("booking.cancellation.confirm") }}
        </UButton>
      </div>
    </aside>
  </div>
</template>

<script setup>
import CancellationBookingCard from "~/components/cancellation/CancellationBookingCard.vue";
import CancellationRefundSummary from "~/components/cancellation/CancellationRefundSummary.vue";
import CancellationSeriesCard from "~/components/cancellation/CancellationSeriesCard.vue";

/**
 * What the confirmation of a cancellation request cancels, with the refund
 * of now, and the button that does it (`confirm`): one booking, or the dates
 * of a series with those left out and why. Laid out like the form of the
 * request.
 */

const props = defineProps({
  /** As `readCancellationConfirmation` reads it, still cancellable. */
  view: {
    type: Object,
    required: true,
  },
  /** The tenant's name, or words in its place. */
  tenantName: {
    type: String,
    required: true,
  },
  confirming: {
    type: Boolean,
    default: false,
  },
  /** The numbers of the dates the last confirmation failed at. */
  failedIds: {
    type: Array,
    default: () => [],
  },
  /** The last confirmation failed and can be tried again. */
  failed: {
    type: Boolean,
    default: false,
  },
});

const emit = defineEmits(["confirm"]);

const several = computed(() => props.view.bookings.length > 1);
const groups = computed(() => [
  {
    name: "toCancel",
    dates: props.view.bookings
      .filter(({ cancellable }) => cancellable)
      .map((booking) =>
        props.failedIds.includes(booking.id)
          ? { ...booking, reason: "failed" }
          : booking,
      ),
  },
  {
    name: "leftOut",
    dates: props.view.bookings.filter(({ cancellable }) => !cancellable),
  },
]);

const amountHeadingId = "cancellation-confirmation-amount";
const submitHintId = "cancellation-confirmation-submit-hint";

/** Darker than the theme's, as in the form of the request (WCAG 1.4.3). */
const ERROR_TEXT = "text-red-800 dark:text-red-200";
const ERROR_ALERT_UI = {
  title: ERROR_TEXT,
  description: ERROR_TEXT,
  icon: ERROR_TEXT,
};
</script>
