<template>
  <div>
    <CancellationRefundSummary
      v-if="choice.refundPreview"
      :preview="choice.refundPreview"
      :paid="choice.paid"
      :several="choice.dates.length > 1"
      :tenant-name="tenantName"
    />
    <p v-else class="text-sm text-gray-700 dark:text-gray-200">
      {{ $t("booking.cancellationRequest.previewMissing") }}
    </p>
    <p
      v-if="choice.refundPreview?.originalAmountEur !== 0"
      class="mt-3 text-sm text-gray-600 dark:text-gray-300"
    >
      {{ $t("booking.cancellationRequest.finalAmount") }}
    </p>
  </div>
</template>

<script setup>
import CancellationRefundSummary from "~/components/cancellation/CancellationRefundSummary.vue";

/** The refund a cancellation request would bring, before it is confirmed. */

defineProps({
  /** As `cancellationChoiceOf` names it. */
  choice: {
    type: Object,
    required: true,
  },
  tenantName: {
    type: String,
    required: true,
  },
});
</script>
