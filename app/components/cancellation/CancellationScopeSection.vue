<template>
  <section
    :aria-labelledby="headingId"
    class="flex flex-col gap-6 rounded-md bg-gray-50 p-6 dark:bg-gray-900/60 md:p-8"
  >
    <div>
      <h2
        :id="headingId"
        class="text-lg font-semibold text-gray-900 dark:text-white"
      >
        {{ $t("booking.cancellationRequest.scope.heading") }}
      </h2>

      <URadioGroup
        v-if="items.length > 1"
        :model-value="choice.scope"
        :legend="$t('booking.cancellationRequest.scope.legend')"
        :items="items"
        variant="card"
        color="secondary"
        :disabled="disabled"
        class="mt-4"
        :ui="{
          legend: 'text-sm font-medium mb-2',
          description: 'text-gray-600 dark:text-gray-300',
        }"
        @update:model-value="scope = $event"
      />
      <!-- This date cannot be cancelled: there is nothing to choose. -->
      <div v-else class="mt-2 text-sm">
        <p class="font-semibold text-gray-900 dark:text-white">
          {{ $t("booking.cancellationRequest.scope.series") }}
        </p>
        <p class="mt-1 text-gray-600 dark:text-gray-300">
          {{ $t("booking.cancellationRequest.scope.seriesOnly") }}
        </p>
      </div>
    </div>

    <CancellationDateList
      v-if="choice.dates.length > 0"
      name="series"
      :heading="
        $t('booking.cancellationRequest.scope.datesHeading', {
          count: choice.dates.length,
        })
      "
      :dates="choice.dates"
    />

    <div>
      <h3 class="mb-3 text-base font-semibold text-gray-900 dark:text-white">
        {{ $t("booking.cancellationConfirmation.amountHeading") }}
      </h3>
      <CancellationExpectedRefund :choice="choice" :tenant-name="tenantName" />
    </div>
  </section>
</template>

<script setup>
import CancellationDateList from "~/components/cancellation/CancellationDateList.vue";
import CancellationExpectedRefund from "~/components/cancellation/CancellationExpectedRefund.vue";
import { useFormatting } from "~/composables/utils/useFormatting.js";
import {
  CANCELLATION_SCOPE,
  offeredScopesOf,
} from "~/utils/bookingCancellationRequest.js";

/**
 * Where the backend offers to cancel the whole series: the choice between it
 * and this date, with the dates and the refund of what is chosen.
 */

const props = defineProps({
  /** As `readCancellationView` reads it, with its series offered. */
  view: {
    type: Object,
    required: true,
  },
  /** As `cancellationChoiceOf` names it, for the scope chosen. */
  choice: {
    type: Object,
    required: true,
  },
  tenantName: {
    type: String,
    required: true,
  },
  disabled: {
    type: Boolean,
    default: false,
  },
});

/** One of `CANCELLATION_SCOPE`. */
const scope = defineModel("scope", { type: String, required: true });

const { t } = useI18n();
const { formatPeriod } = useFormatting();

const headingId = "cancellation-scope-heading";

const items = computed(() =>
  offeredScopesOf(props.view).map((value) => ({
    value,
    label: t(`booking.cancellationRequest.scope.${value}`),
    description:
      value === CANCELLATION_SCOPE.SERIES
        ? t("booking.cancellationRequest.scope.seriesHint", {
            count: props.view.series.bookings.length,
          })
        : formatPeriod(
            props.view.booking.timeBegin,
            props.view.booking.timeEnd,
          ) || t("booking.cancellationRequest.bookingTitle", {
            id: props.view.booking.id,
          }),
  })),
);
</script>
