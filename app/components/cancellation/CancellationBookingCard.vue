<template>
  <article
    :aria-labelledby="headingId"
    class="rounded-md bg-gray-50 p-6 dark:bg-gray-900/60 md:p-8"
  >
    <div v-if="$slots.badge" class="mb-4">
      <slot name="badge" />
    </div>

    <h2
      :id="headingId"
      class="text-xl font-semibold text-gray-900 dark:text-white md:text-2xl"
    >
      {{ $t("booking.cancellationRequest.bookingTitle", { id: booking.id }) }}
    </h2>

    <!-- The objects booked, each on its own line. -->
    <ul
      v-if="booking.bookableTitles.length > 0"
      :aria-label="$t('booking.cancellationRequest.offer')"
      class="mt-2 space-y-1 text-base text-gray-700 dark:text-gray-200"
    >
      <li
        v-for="(title, index) in booking.bookableTitles"
        :key="index"
        class="flex items-center gap-2"
      >
        <UIcon name="i-lucide-box" class="h-4 w-4 shrink-0 text-primary" />
        {{ title }}
      </li>
    </ul>

    <dl
      v-if="facts.length > 0"
      class="mt-6 grid gap-x-8 gap-y-4 border-t border-gray-200/80 pt-6 dark:border-gray-800 sm:grid-cols-2"
    >
      <div v-for="fact in facts" :key="fact.label" class="space-y-1">
        <dt
          class="text-xs font-medium tracking-wide text-gray-600 dark:text-gray-300"
        >
          {{ fact.label }}
        </dt>
        <dd class="text-sm font-semibold text-gray-900 dark:text-white">
          {{ fact.value }}
        </dd>
      </div>
    </dl>

    <div
      v-if="$slots.default"
      class="mt-6 border-t border-gray-200/80 pt-6 dark:border-gray-800"
    >
      <slot />
    </div>
  </article>
</template>

<script setup>
import { useFormatting } from "~/composables/utils/useFormatting.js";

/**
 * Which booking a cancellation page is about: number, objects, period and
 * tenant. The slot `badge` stands above the number, the default slot below
 * the facts, such as the refund.
 */

const props = defineProps({
  /** As `readLinkedBooking` reads it. */
  booking: {
    type: Object,
    required: true,
  },
  tenantName: {
    type: String,
    default: "",
  },
});

const { t } = useI18n();
const { formatDateRange } = useFormatting();

const headingId = `cancellation-booking-${props.booking.id}`;

/** Those known only: a booking without a time has no period. */
const facts = computed(() =>
  [
    {
      label: t("booking.cancellationRequest.period"),
      value: formatDateRange(props.booking.timeBegin, props.booking.timeEnd),
    },
    { label: t("booking.cancellationRequest.tenant"), value: props.tenantName },
  ].filter((fact) => fact.value),
);
</script>
