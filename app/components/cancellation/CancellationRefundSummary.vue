<template>
  <div v-if="loading" aria-busy="true">
    <dl class="text-sm">
      <div
        class="flex justify-between py-2.5 border-b border-gray-100 dark:border-gray-800"
      >
        <dt>{{ $t("booking.cancellation.originalAmount") }}</dt>
        <dd><USkeleton class="h-4 w-14" /></dd>
      </div>
      <div
        class="flex justify-between py-2.5 border-b border-gray-100 dark:border-gray-800"
      >
        <dt>{{ $t(figures.line.labelKey) }}</dt>
        <dd><USkeleton class="h-4 w-16" /></dd>
      </div>
      <div
        class="flex justify-between pt-3 mt-0.5 border-t border-gray-300 dark:border-gray-600 font-semibold"
      >
        <dt>{{ $t(figures.total.labelKey) }}</dt>
        <dd><USkeleton class="h-5 w-20" /></dd>
      </div>
    </dl>
    <USkeleton class="h-3.5 w-full mt-4" />
  </div>

  <p
    v-else-if="figures.free"
    class="text-sm text-gray-600 dark:text-gray-300"
  >
    {{
      $t(
        several
          ? "booking.cancellation.several.free"
          : "booking.cancellation.freeBooking",
      )
    }}
  </p>

  <!-- Unpaid and no fee by the tiers: nothing to refund, nothing to pay. -->
  <p
    v-else-if="!paid && !figures.feeDue"
    class="flex gap-2.5 text-sm text-gray-700 dark:text-gray-200 bg-gray-100 dark:bg-gray-800 rounded-md px-3.5 py-2.5"
  >
    <UIcon
      name="i-lucide-info"
      class="w-4.5 h-4.5 shrink-0 mt-0.5 text-gray-500"
    />
    <span>{{ hints.unpaid }}</span>
  </p>

  <!-- Paid: the refund. Unpaid with a fee by the tiers: the fee still to pay. -->
  <div v-else>
    <p
      v-if="figures.feeDue"
      class="flex gap-2.5 text-sm text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950 rounded-md px-3.5 py-2.5 mb-4"
    >
      <UIcon
        name="i-lucide-triangle-alert"
        class="w-4.5 h-4.5 shrink-0 mt-0.5"
      />
      <span>{{ hints.unpaid }}</span>
    </p>
    <dl class="text-sm">
      <div
        class="flex justify-between gap-3 py-2.5 border-b border-gray-100 dark:border-gray-800"
      >
        <dt class="text-gray-700 dark:text-gray-300">
          {{ $t("booking.cancellation.originalAmount") }}
        </dt>
        <dd class="tabular-nums">
          {{ formatPrice(preview.originalAmountEur) }}
        </dd>
      </div>
      <div
        class="flex justify-between gap-3 py-2.5 border-b border-gray-100 dark:border-gray-800"
      >
        <dt class="text-gray-700 dark:text-gray-300">
          {{ $t(figures.line.labelKey) }}
          <span
            v-if="figures.line.percent !== null"
            class="text-gray-400 ml-1.5"
          >
            {{
              $t("booking.cancellation.feePercent", {
                percent: figures.line.percent,
              })
            }}
          </span>
        </dt>
        <dd class="tabular-nums">
          − {{ formatPrice(figures.line.amountEur) }}
        </dd>
      </div>
      <div
        class="flex justify-between gap-3 pt-3 mt-0.5 border-t border-gray-300 dark:border-gray-600 text-base font-semibold"
      >
        <dt>{{ $t(figures.total.labelKey) }}</dt>
        <dd class="tabular-nums">
          {{ formatPrice(figures.total.amountEur) }}
        </dd>
      </div>
    </dl>
    <p
      v-if="tierText"
      class="text-sm text-gray-500 dark:text-gray-400 mt-3"
    >
      {{ tierText }}
    </p>
  </div>
</template>

<script setup>
import { useFormatting } from "~/composables/utils/useFormatting.js";
import { refundFiguresOf, refundHintsOf } from "~/utils/cancellationRefund.js";

/**
 * The refund of a cancellation, or what stays to pay: the figures of the
 * backend's preview with the tier that applies. Shown by the dialog of the
 * account and by the cancellation page.
 */

const props = defineProps({
  /** The backend's preview; `null` only while `loading`. */
  preview: {
    type: Object,
    default: null,
  },
  paid: {
    type: Boolean,
    required: true,
  },
  tenantName: {
    type: String,
    required: true,
  },
  /** The preview sums up several dates of a series. */
  several: {
    type: Boolean,
    default: false,
  },
  loading: {
    type: Boolean,
    default: false,
  },
  /** A sentence after the tier, such as where the final amount is found. */
  note: {
    type: String,
    default: "",
  },
});

const { t } = useI18n();
const { formatPrice } = useFormatting();

const figures = computed(() =>
  refundFiguresOf(props.preview, { paid: props.paid }),
);
const hints = computed(() =>
  refundHintsOf(
    props.preview,
    { paid: props.paid, tenant: props.tenantName, several: props.several },
    { t, formatPrice },
  ),
);
const tierText = computed(() =>
  [hints.value.tier, props.note].filter(Boolean).join(" "),
);
</script>
