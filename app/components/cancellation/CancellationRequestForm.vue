<template>
  <div class="grid gap-4 md:gap-10 lg:grid-cols-[minmax(0,1fr)_18rem]">
    <form
      :id="formId"
      novalidate
      class="flex min-w-0 flex-col gap-4 md:gap-6"
      @submit.prevent="send"
    >
      <UAlert
        v-if="choice.openRequest"
        color="warning"
        variant="soft"
        icon="i-lucide-hourglass"
        :title="$t('booking.cancellationRequest.openTitle')"
        :description="$t(OPEN_TEXT_KEYS[choice.covers])"
        :ui="OPEN_ALERT_UI"
      />

      <CancellationBookingCard
        :booking="view.booking"
        :tenant-name="view.tenantName"
      >
        <!-- Paid or not says nothing of a date no longer to cancel. -->
        <template v-if="view.cancellable" #badge>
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

        <!-- With a choice it stands below that. -->
        <template v-if="!view.series?.offered" #default>
          <CancellationExpectedRefund :choice="choice" :tenant-name="tenant" />
        </template>
      </CancellationBookingCard>

      <CancellationScopeSection
        v-if="view.series?.offered"
        v-model:scope="scope"
        :view="view"
        :choice="choice"
        :tenant-name="tenant"
        :disabled="busy"
      />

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
          :disabled="busy"
          @update:model-value="reasonTouched = true"
        />
        <CancellationBankFields
          v-if="choice.paid"
          :form="form"
          :several="choice.dates.length > 1"
          :tenant-name="tenant"
          :input-ids="ids"
          :field-ui="FIELD_UI"
          :errors="{ iban: errorOf('iban'), bic: errorOf('bic') }"
          :disabled="busy"
        />
      </section>
    </form>

    <aside class="lg:sticky lg:top-6 lg:self-start">
      <div class="rounded-lg bg-gray-50 px-5 py-6 dark:bg-gray-900/60">
        <!--
          What the request covers where there is a choice, and what comes back
          or stays to pay, where there is an amount. It follows the choice
          further up, so it is announced.
        -->
        <div
          v-if="showsTotal || view.series?.offered"
          aria-live="polite"
          aria-atomic="true"
          class="mb-4 border-b border-gray-200 pb-5 dark:border-gray-800"
        >
          <p class="text-sm font-medium text-gray-600 dark:text-gray-300">
            {{ $t("booking.cancellationRequest.summary") }}
          </p>
          <p
            v-if="view.series?.offered"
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
  </div>
</template>

<script setup>
import CancellationBankFields from "~/components/cancellation/CancellationBankFields.vue";
import CancellationBookingCard from "~/components/cancellation/CancellationBookingCard.vue";
import CancellationExpectedRefund from "~/components/cancellation/CancellationExpectedRefund.vue";
import CancellationReasonField from "~/components/cancellation/CancellationReasonField.vue";
import CancellationScopeSection from "~/components/cancellation/CancellationScopeSection.vue";
import { useBookings } from "~/composables/api/useBookings.js";
import { useFormatting } from "~/composables/utils/useFormatting.js";
import {
  CANCELLATION_REQUEST_FAILURE,
  CANCELLATION_SCOPE,
  cancellationChoiceOf,
  resolveCancellationRequestFailure,
} from "~/utils/bookingCancellationRequest.js";
import {
  cancellationBodyOf,
  cancellationFormErrorsOf,
  keptFieldErrorsOf,
} from "~/utils/cancellationForm.js";
import { refundFiguresOf } from "~/utils/cancellationRefund.js";

/**
 * The form of the cancellation request, laid out like the withdrawal form:
 * the booking with its refund, for a series the choice between this date and
 * all of them, the reason and the bank details, and the actions in a side
 * card. Emits `sent` with what was chosen, and `failed` with a failure the
 * page has to answer (the link does not count, the booking or the series
 * cannot be cancelled). What is filled in belongs to the page, so it outlives
 * a reload.
 */

const props = defineProps({
  /** As `readCancellationView` reads it, with something left to cancel. */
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
  /** The page reads the view again. */
  reloading: {
    type: Boolean,
    default: false,
  },
});

/** The fields, as `emptyCancellationForm` begins them. */
const form = defineModel("form", { type: Object, required: true });
/** The scope chosen, one of `CANCELLATION_SCOPE`. */
const scope = defineModel("scope", { type: String, required: true });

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

/** What the open request is replaced at. */
const OPEN_TEXT_KEYS = {
  booking: "booking.cancellationRequest.openText",
  date: "booking.cancellationRequest.openTextDate",
  series: "booking.cancellationRequest.openTextSeries",
};

const submitting = ref(false);
const busy = computed(() => submitting.value || props.reloading);
const submitFailed = ref(false);
const triedToSend = ref(false);
const reasonTouched = ref(false);
/** The backend's own check of a field, until the field changes. */
const serverErrors = ref({});

const tenant = computed(
  () =>
    props.view.tenantName || t("booking.cancellationRequest.tenantFallback"),
);

const choice = computed(() => cancellationChoiceOf(props.view, scope.value));
const forSeries = computed(
  () => choice.value.scope === CANCELLATION_SCOPE.SERIES,
);
const scopeText = computed(() => {
  const name = t(`booking.cancellationRequest.scope.${choice.value.scope}`);
  return forSeries.value ? `${name} (${choice.value.dates.length})` : name;
});

const figures = computed(() =>
  refundFiguresOf(choice.value.refundPreview, { paid: choice.value.paid }),
);
const showsTotal = computed(
  () =>
    choice.value.refundPreview !== null &&
    (choice.value.paid || figures.value.feeDue),
);
/** Of the booking of the link, whatever is chosen. */
const paymentBadge = computed(() => {
  if (props.view.paid) return t("booking.cancellationRequest.paid");
  return props.view.refundPreview?.originalAmountEur === 0
    ? t("booking.cancellationRequest.free")
    : t("booking.cancellationRequest.unpaid");
});

const errors = computed(() => ({
  ...serverErrors.value,
  ...cancellationFormErrorsOf(form.value, { paid: choice.value.paid }),
}));
const hasErrors = computed(() => Object.keys(errors.value).length > 0);
function errorOf(field) {
  const key = errors.value[field];
  return key ? t(key) : undefined;
}

watch(
  () => ({ form: { ...form.value }, paid: choice.value.paid }),
  (now, before) => {
    serverErrors.value = keptFieldErrorsOf(
      serverErrors.value,
      now.form,
      before.form,
      { paid: now.paid },
    );
  },
);
// A failure is that of what was chosen then.
watch(scope, () => {
  submitFailed.value = false;
});

async function focusFirstError() {
  // The fields are disabled while sending and take no focus until then.
  await nextTick();
  const field = Object.keys(ids).find((name) => errors.value[name]);
  if (field) document.getElementById(ids[field])?.focus();
}

async function send() {
  if (busy.value) return;
  triedToSend.value = true;
  reasonTouched.value = true;
  submitFailed.value = false;
  if (hasErrors.value) {
    focusFirstError();
    return;
  }

  submitting.value = true;
  const sending = choice.value;
  let failure;
  try {
    await requestCancellation(props.tenantId, props.view.booking.id, {
      token: props.token,
      ...cancellationBodyOf(form.value, {
        paid: sending.paid,
        scope: sending.sentScope,
      }),
    });
    emit("sent", sending);
    return;
  } catch (error) {
    failure = resolveCancellationRequestFailure(error, {
      scope: sending.sentScope,
    });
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
