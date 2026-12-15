<template>
  <aside class="lg:sticky lg:top-6 lg:self-start">
    <div class="rounded-lg bg-gray-50 px-5 py-6 dark:bg-gray-900/60">
      <!--
        What the request covers where there is a choice, and what comes back
        or stays to pay, where there is an amount. It follows the choice
        further up, so it is announced.
      -->
      <div
        v-if="showsTotal || chosen"
        aria-live="polite"
        aria-atomic="true"
        class="mb-4 border-b border-gray-200 pb-5 dark:border-gray-800"
      >
        <p class="text-sm font-medium text-gray-600 dark:text-gray-300">
          {{ $t("booking.cancellationRequest.summary") }}
        </p>
        <p
          v-if="chosen"
          class="mt-1 text-sm font-semibold text-gray-900 dark:text-white"
        >
          {{ scopeText }}
        </p>
        <dl
          v-if="showsTotal"
          class="mt-3 flex items-center justify-between gap-3"
        >
          <dt class="text-sm text-gray-600 dark:text-gray-300">
            {{
              $t(
                choice.paid
                  ? "booking.cancellation.expectedRefund"
                  : "booking.cancellation.dueNow",
              )
            }}
          </dt>
          <dd
            class="whitespace-nowrap text-lg font-semibold tabular-nums text-gray-900 dark:text-white"
          >
            {{ formatPrice(figures.total.amountEur) }}
          </dd>
        </dl>
      </div>

      <div class="flex flex-col gap-3">
        <!-- Announced as soon as it appears; it names no field, the fields do. -->
        <div role="alert" aria-atomic="true">
          <UAlert
            v-if="hasErrors"
            color="error"
            variant="soft"
            icon="i-lucide-circle-alert"
            :title="$t('booking.cancellationRequest.errorSummary')"
            :ui="ERROR_ALERT_UI"
          />
          <UAlert
            v-else-if="failed"
            color="error"
            variant="soft"
            icon="i-lucide-circle-x"
            :title="$t('booking.cancellationRequest.failedTitle')"
            :description="$t('booking.cancellationRequest.failedText')"
            :ui="ERROR_ALERT_UI"
          />
        </div>

        <p
          :id="submitHintId"
          class="text-sm text-gray-600 dark:text-gray-300"
        >
          {{
            $t(
              forSeries
                ? "booking.cancellationRequest.submitHintSeries"
                : "booking.cancellationRequest.submitHint",
            )
          }}
        </p>
        <UButton
          type="submit"
          :form="formId"
          :aria-describedby="submitHintId"
          color="primary"
          block
          icon="i-lucide-send"
          :loading="busy"
          :style="{ color: 'var(--ui-primary-contrast)' }"
        >
          {{
            $t(
              forSeries
                ? "booking.cancellationRequest.submitSeries"
                : "booking.cancellationRequest.submit",
            )
          }}
        </UButton>
      </div>
    </div>
  </aside>
</template>

<script setup>
import { useFormatting } from "~/composables/utils/useFormatting.js";
import { CANCELLATION_SCOPE } from "~/utils/bookingCancellationRequest.js";
import { refundFiguresOf } from "~/utils/cancellationRefund.js";
import { ERROR_ALERT_UI } from "~/utils/formErrorUi.js";

/**
 * The side card of the cancellation request: what it covers and comes to,
 * why it did not go out, and the button that sends the form beside it.
 */

const props = defineProps({
  /** The id of the form the button sends. */
  formId: {
    type: String,
    required: true,
  },
  /** As `cancellationChoiceOf` names it. */
  choice: {
    type: Object,
    required: true,
  },
  /** There is a series to choose, so the card names what was chosen. */
  chosen: {
    type: Boolean,
    required: true,
  },
  /** Fields stand in the way of sending. */
  hasErrors: {
    type: Boolean,
    required: true,
  },
  /** The last try failed and may be repeated. */
  failed: {
    type: Boolean,
    required: true,
  },
  busy: {
    type: Boolean,
    required: true,
  },
});

const { t } = useI18n();
const { formatPrice } = useFormatting();

const submitHintId = computed(() => `${props.formId}-submit-hint`);

const forSeries = computed(
  () => props.choice.scope === CANCELLATION_SCOPE.SERIES,
);
const scopeText = computed(() => {
  const name = t(`booking.cancellationRequest.scope.${props.choice.scope}`);
  return forSeries.value ? `${name} (${props.choice.dates.length})` : name;
});

const figures = computed(() =>
  refundFiguresOf(props.choice.refundPreview, { paid: props.choice.paid }),
);
const showsTotal = computed(
  () =>
    props.choice.refundPreview !== null &&
    (props.choice.paid || figures.value.feeDue),
);
</script>
