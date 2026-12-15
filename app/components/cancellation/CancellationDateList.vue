<template>
  <section :aria-labelledby="headingId">
    <component
      :is="headingTag"
      :id="headingId"
      class="text-base font-semibold text-gray-900 dark:text-white"
    >
      {{ heading }}
    </component>
    <ul
      :id="listId"
      class="mt-3 divide-y divide-gray-200 border-y border-gray-200 dark:divide-gray-800 dark:border-gray-800"
    >
      <li
        v-for="(date, index) in shown"
        :key="date.id ?? index"
        class="py-2.5 text-sm break-words"
      >
        <p class="font-medium tabular-nums text-gray-900 dark:text-white">
          {{ formatPeriod(date.timeBegin, date.timeEnd) || titleOf(date) }}
        </p>
        <p
          v-if="detailsOf(date)"
          class="mt-0.5 text-gray-600 dark:text-gray-300"
        >
          {{ detailsOf(date) }}
        </p>
        <p
          v-if="reasonOf(date)"
          class="mt-1 flex gap-1.5 text-amber-900 dark:text-amber-100"
        >
          <UIcon name="i-lucide-info" class="mt-0.5 h-4 w-4 shrink-0" />
          <span>{{ reasonOf(date) }}</span>
        </p>
        <!-- The tenant's own words, line breaks kept. -->
        <p
          v-if="date.contactHint"
          class="mt-1 whitespace-pre-line text-gray-700 dark:text-gray-200"
        >
          {{ date.contactHint }}
        </p>
      </li>
    </ul>
    <!-- One button that stays, so the focus does when the list unfolds. -->
    <UButton
      v-if="foldable"
      color="primary"
      variant="ghost"
      class="mt-2"
      :icon="unfolded ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'"
      :aria-expanded="unfolded"
      :aria-controls="listId"
      @click="unfolded = !unfolded"
    >
      {{
        unfolded
          ? $t("common.showLess")
          : $t("booking.cancellationRequest.dates.showAll", {
              count: dates.length,
            })
      }}
    </UButton>
  </section>
</template>

<script setup>
import { useFormatting } from "~/composables/utils/useFormatting.js";

/**
 * Dates of a series on the cancellation pages, each with its period, what was
 * booked and, where it is not cancelled, why. A long series is folded, the
 * heading should name how many there are.
 */

/** Dates a folded list shows; it folds only where more than one is hidden. */
const FOLDED_COUNT = 5;

const props = defineProps({
  /** Unique on the page: the ids of heading and list come from it. */
  name: {
    type: String,
    required: true,
  },
  heading: {
    type: String,
    required: true,
  },
  /** The level the heading has below the one above it. */
  headingTag: {
    type: String,
    default: "h3",
  },
  /**
   * As `readBookedDate` reads them, with the booking number as `id` where
   * the backend names it, and `reason`, a key of
   * `booking.cancellationConfirmation.series.reason`, else `blockedReason`;
   * `contactHint` whom to ask instead.
   */
  dates: {
    type: Array,
    required: true,
  },
});

const { t } = useI18n();
const { formatPeriod } = useFormatting();

const headingId = computed(() => `cancellation-dates-${props.name}`);
const listId = computed(() => `${headingId.value}-list`);

const unfolded = ref(false);
const foldable = computed(() => props.dates.length > FOLDED_COUNT + 1);
const shown = computed(() =>
  foldable.value && !unfolded.value
    ? props.dates.slice(0, FOLDED_COUNT)
    : props.dates,
);

const titleOf = (date) => date.bookableTitles.join(", ") || date.title;

/** What was booked, where the period already stands above, and the number. */
function detailsOf(date) {
  return [
    formatPeriod(date.timeBegin, date.timeEnd) ? titleOf(date) : "",
    date.id ? `#${date.id}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

function reasonOf(date) {
  const reason = date.reason ?? date.blockedReason;
  return reason
    ? t(`booking.cancellationConfirmation.series.reason.${reason}`)
    : "";
}
</script>
