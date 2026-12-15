<template>
  <CancellationOutcome
    ref="card"
    tone="done"
    :badge="$t('booking.cancellationConfirmation.doneBadge')"
    :title="$t('booking.cancellationConfirmation.doneTitle')"
    :booking-id="several ? '' : bookingId"
  >
    <p>{{ text }}</p>
    <template v-if="several" #dates>
      <CancellationDateList
        v-for="group in outcomeGroupsOf(outcome)"
        :key="group.name"
        :name="group.name"
        :heading="
          $t(`booking.cancellationConfirmation.series.${group.name}`, {
            count: group.dates.length,
          })
        "
        :dates="group.dates"
      />
    </template>
  </CancellationOutcome>
</template>

<script setup>
import CancellationDateList from "~/components/cancellation/CancellationDateList.vue";
import CancellationOutcome from "~/components/cancellation/CancellationOutcome.vue";
import { outcomeGroupsOf } from "~/utils/bookingCancellationConfirmation.js";

/**
 * What the confirmation came to, in place of its button: the booking, or the
 * dates of a series by what happened to each.
 */

const props = defineProps({
  /** As `readConfirmationOutcome` reads it. */
  outcome: {
    type: Object,
    required: true,
  },
  several: {
    type: Boolean,
    required: true,
  },
  /** The confirmation mails a cancellation receipt. */
  receiptExpected: {
    type: Boolean,
    required: true,
  },
  bookingId: {
    type: String,
    required: true,
  },
});

const { t } = useI18n();

const text = computed(() => {
  const name = props.receiptExpected ? "doneTextPriced" : "doneText";
  if (!props.several) return t(`booking.cancellationConfirmation.${name}`);

  const seriesText = (key, { length: count }) =>
    t(`booking.cancellationConfirmation.series.${key}`, { count }, count);
  const { cancelled, alreadyCancelled } = props.outcome;
  // None where a click at the same moment was first at every date.
  return cancelled.length > 0
    ? seriesText(name, cancelled)
    : seriesText("doneTextBefore", alreadyCancelled);
});

const card = useTemplateRef("card");
defineExpose({
  focus: () => card.value?.focus(),
});
</script>
