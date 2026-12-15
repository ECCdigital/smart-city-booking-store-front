<template>
  <div class="grid gap-4 md:gap-10 lg:grid-cols-[minmax(0,1fr)_18rem]">
    <div class="flex min-w-0 flex-col gap-4 md:gap-6">
      <CancellationBookingCard
        v-for="booking in view.bookings"
        :key="booking.id"
        :booking="booking"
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
        <CancellationRefundSummary
          v-if="view.refundPreview"
          :preview="view.refundPreview"
          :paid="view.paid"
          :tenant-name="tenantName"
          :note="$t('booking.cancellation.finalAmountReceipt')"
        />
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
            :title="$t('booking.cancellation.failedTitle')"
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

/**
 * What the confirmation of a cancellation request cancels, with the refund
 * of now, and the button that does it (`confirm`). Laid out like the form of
 * the request.
 */

defineProps({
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
  /** The last confirmation failed and can be tried again. */
  failed: {
    type: Boolean,
    default: false,
  },
});

const emit = defineEmits(["confirm"]);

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
