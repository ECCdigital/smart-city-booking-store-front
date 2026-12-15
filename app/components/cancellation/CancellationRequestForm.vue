<template>
  <div class="grid gap-4 md:gap-10 lg:grid-cols-[minmax(0,1fr)_18rem]">
    <form
      :id="formId"
      novalidate
      class="flex min-w-0 flex-col gap-4 md:gap-6"
      @submit.prevent="send"
    >
      <UAlert
        v-if="view.openRequest"
        color="warning"
        variant="soft"
        icon="i-lucide-hourglass"
        :title="$t('booking.cancellationRequest.openTitle')"
        :description="$t('booking.cancellationRequest.openText')"
        :ui="OPEN_ALERT_UI"
      />

      <CancellationBookingCard
        :booking="view.booking"
        :tenant-name="view.tenantName"
      >
        <template #badge>
          <span
            class="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium"
            :class="
              view.paid
                ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/60 dark:text-emerald-100'
                : 'bg-sky-100 text-sky-900 dark:bg-sky-900/60 dark:text-sky-100'
            "
          >
            <UIcon
              :name="view.paid ? 'i-lucide-banknote' : 'i-lucide-receipt'"
              class="h-3.5 w-3.5"
            />
            {{ paymentBadge }}
          </span>
        </template>

        <CancellationRefundSummary
          v-if="view.refundPreview"
          :preview="view.refundPreview"
          :paid="view.paid"
          :tenant-name="tenant"
        />
        <p v-else class="text-sm text-gray-700 dark:text-gray-200">
          {{ $t("booking.cancellationRequest.previewMissing") }}
        </p>
        <p
          v-if="!figures.free"
          class="mt-3 text-sm text-gray-600 dark:text-gray-300"
        >
          {{ $t("booking.cancellationRequest.finalAmount") }}
        </p>
      </CancellationBookingCard>

      <section
        :aria-labelledby="detailsHeadingId"
        class="flex flex-col gap-5 rounded-md bg-gray-50 p-6 dark:bg-gray-900/60 md:p-8"
      >
        <div>
          <h2
            :id="detailsHeadingId"
            class="text-lg font-semibold text-gray-900 dark:text-white"
          >
            {{ $t("booking.cancellationRequest.detailsHeading") }}
          </h2>
          <p class="mt-1 text-sm text-gray-600 dark:text-gray-300">
            {{ $t("booking.cancellationRequest.requiredNote") }}
          </p>
        </div>

        <CancellationReasonField
          v-model="form.reason"
          :input-id="ids.reason"
          :field-ui="FIELD_UI"
          :error="reasonTouched ? errorOf('reason') : undefined"
          :disabled="submitting"
          @update:model-value="reasonTouched = true"
        />
        <CancellationBankFields
          v-if="view.paid"
          :form="form"
          :tenant-name="tenant"
          :input-ids="ids"
          :field-ui="FIELD_UI"
          :errors="{ iban: errorOf('iban'), bic: errorOf('bic') }"
          :disabled="submitting"
        />
      </section>
    </form>

    <aside class="lg:sticky lg:top-6 lg:self-start">
      <div class="rounded-lg bg-gray-50 px-5 py-6 dark:bg-gray-900/60">
        <!-- What comes back or stays to pay, where there is an amount. -->
        <div
          v-if="showsTotal"
          class="mb-4 border-b border-gray-200 pb-5 dark:border-gray-800"
        >
          <p class="text-sm font-medium text-gray-600 dark:text-gray-300">
            {{ $t("booking.cancellationRequest.summary") }}
          </p>
          <dl class="mt-3 flex items-center justify-between gap-3">
            <dt class="text-sm text-gray-600 dark:text-gray-300">
              {{
                $t(
                  view.paid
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
              v-if="triedToSend && hasErrors"
              color="error"
              variant="soft"
              icon="i-lucide-circle-alert"
              :title="$t('booking.cancellationRequest.errorSummary')"
              :ui="ERROR_ALERT_UI"
            />
            <UAlert
              v-else-if="submitFailed"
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
            {{ $t("booking.cancellationRequest.submitHint") }}
          </p>
          <UButton
            type="submit"
            :form="formId"
            :aria-describedby="submitHintId"
            color="primary"
            block
            icon="i-lucide-send"
            :loading="submitting"
            :style="{ color: 'var(--ui-primary-contrast)' }"
          >
            {{ $t("booking.cancellationRequest.submit") }}
          </UButton>
        </div>
      </div>
    </aside>
  </div>
</template>

<script setup>
import CancellationBankFields from "~/components/cancellation/CancellationBankFields.vue";
import CancellationBookingCard from "~/components/cancellation/CancellationBookingCard.vue";
import CancellationReasonField from "~/components/cancellation/CancellationReasonField.vue";
import CancellationRefundSummary from "~/components/cancellation/CancellationRefundSummary.vue";
import { useBookings } from "~/composables/api/useBookings.js";
import { useFormatting } from "~/composables/utils/useFormatting.js";
import {
  CANCELLATION_REQUEST_FAILURE,
  resolveCancellationRequestFailure,
} from "~/utils/bookingCancellationRequest.js";
import {
  cancellationBodyOf,
  cancellationFormErrorsOf,
  emptyCancellationForm,
  keptFieldErrorsOf,
} from "~/utils/cancellationForm.js";
import { refundFiguresOf } from "~/utils/cancellationRefund.js";

/**
 * The form of the cancellation request, laid out like the withdrawal form:
 * the booking with its refund, the reason and the bank details, and the
 * actions in a side card. Emits `sent`, and `failed` with a failure that ends
 * the form (the link does not count, the booking cannot be cancelled).
 */

const props = defineProps({
  /** As `readCancellationView` reads it, for a booking that is cancellable. */
  view: {
    type: Object,
    required: true,
  },
  /** The token of the mail's link. */
  token: {
    type: String,
    required: true,
  },
  tenantId: {
    type: String,
    required: true,
  },
});

const emit = defineEmits(["sent", "failed"]);

const { t } = useI18n();
const { formatPrice } = useFormatting();
const { requestCancellation } = useBookings();

/**
 * The submit button sits in the side card, outside the form it sends. The id
 * comes from the booking, not from `useId()`: that may differ between server
 * and client and leave the button without a form (ECCdigital/tickets#1674).
 */
const formId = `cancellation-form-${props.view.booking.id}`;
const submitHintId = `${formId}-submit-hint`;
const detailsHeadingId = `${formId}-details`;

/** The fields by id, in the order the focus looks for the first one to fix. */
const ids = {
  reason: `${formId}-reason`,
  iban: `${formId}-iban`,
  bic: `${formId}-bic`,
};
/**
 * Darker shades than the theme's for text in colour, so it keeps 4.5:1
 * against the page and the soft alert in both colour modes (WCAG 1.4.3).
 */
const FIELD_UI = { error: "text-red-700 dark:text-red-300" };
const alertUiOf = (colour) => ({
  title: colour,
  description: colour,
  icon: colour,
});
const ERROR_ALERT_UI = alertUiOf("text-red-800 dark:text-red-200");
const OPEN_ALERT_UI = alertUiOf("text-amber-900 dark:text-amber-100");

const form = reactive(emptyCancellationForm());
const submitting = ref(false);
const submitFailed = ref(false);
const triedToSend = ref(false);
const reasonTouched = ref(false);
/** The backend's own check of a field, until the field changes. */
const serverErrors = ref({});

const tenant = computed(
  () =>
    props.view.tenantName || t("booking.cancellationRequest.tenantFallback"),
);

const figures = computed(() =>
  refundFiguresOf(props.view.refundPreview, { paid: props.view.paid }),
);
const showsTotal = computed(
  () =>
    props.view.refundPreview !== null &&
    (props.view.paid || figures.value.feeDue),
);
const paymentBadge = computed(() => {
  if (props.view.paid) return t("booking.cancellationRequest.paid");
  return figures.value.free
    ? t("booking.cancellationRequest.free")
    : t("booking.cancellationRequest.unpaid");
});

const errors = computed(() => ({
  ...serverErrors.value,
  ...cancellationFormErrorsOf(form, { paid: props.view.paid }),
}));
const hasErrors = computed(() => Object.keys(errors.value).length > 0);
function errorOf(field) {
  const key = errors.value[field];
  return key ? t(key) : undefined;
}

watch(
  () => ({ ...form }),
  (now, before) => {
    serverErrors.value = keptFieldErrorsOf(serverErrors.value, now, before, {
      paid: props.view.paid,
    });
  },
);

async function focusFirstError() {
  // The fields are disabled while sending and take no focus until then.
  await nextTick();
  const field = Object.keys(ids).find((name) => errors.value[name]);
  if (field) document.getElementById(ids[field])?.focus();
}

async function send() {
  if (submitting.value) return;
  triedToSend.value = true;
  reasonTouched.value = true;
  submitFailed.value = false;
  if (hasErrors.value) {
    focusFirstError();
    return;
  }

  submitting.value = true;
  let failure;
  try {
    await requestCancellation(props.tenantId, props.view.booking.id, {
      token: props.token,
      ...cancellationBodyOf(form, { paid: props.view.paid }),
    });
    emit("sent");
    return;
  } catch (error) {
    failure = resolveCancellationRequestFailure(error);
  } finally {
    submitting.value = false;
  }

  if (failure?.kind === CANCELLATION_REQUEST_FAILURE.FIELD) {
    serverErrors.value = {
      ...serverErrors.value,
      [failure.field]: failure.messageKey,
    };
    focusFirstError();
  } else if (failure) {
    emit("failed", failure);
  } else {
    submitFailed.value = true;
  }
}
</script>
