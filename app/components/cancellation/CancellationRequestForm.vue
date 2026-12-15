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
        :ui="WARNING_ALERT_UI"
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

    <CancellationRequestSummary
      :form-id="formId"
      :choice="choice"
      :chosen="view.series?.offered === true"
      :has-errors="triedToSend && hasErrors"
      :failed="submitFailed"
      :busy="busy"
    />
  </div>
</template>

<script setup>
import CancellationBankFields from "~/components/cancellation/CancellationBankFields.vue";
import CancellationBookingCard from "~/components/cancellation/CancellationBookingCard.vue";
import CancellationExpectedRefund from "~/components/cancellation/CancellationExpectedRefund.vue";
import CancellationReasonField from "~/components/cancellation/CancellationReasonField.vue";
import CancellationRequestSummary from "~/components/cancellation/CancellationRequestSummary.vue";
import CancellationScopeSection from "~/components/cancellation/CancellationScopeSection.vue";
import { useBookings } from "~/composables/api/useBookings.js";
import {
  CANCELLATION_REQUEST_FAILURE,
  cancellationChoiceOf,
  resolveCancellationRequestFailure,
} from "~/utils/bookingCancellationRequest.js";
import {
  cancellationBodyOf,
  cancellationFormErrorsOf,
  keptFieldErrorsOf,
} from "~/utils/cancellationForm.js";
import { FIELD_UI, WARNING_ALERT_UI } from "~/utils/formErrorUi.js";

/**
 * The form of the cancellation request, laid out like the withdrawal form:
 * the booking with its refund, for a series the choice between this date and
 * all of them, the reason and the bank details; what it comes to and the
 * button in a side card. Emits `sent` with what was chosen, and `failed` with a failure the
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
const { requestCancellation } = useBookings();

/**
 * The side card's button sends the form from outside it. The id comes from the booking, not from `useId()`: that may differ between server
 * and client and leave the button without a form (ECCdigital/tickets#1674).
 */
const formId = `cancellation-form-${props.view.booking.id}`;
const detailsHeadingId = `${formId}-details`;

/** The fields by id, in the order the focus looks for the first one to fix. */
const ids = {
  reason: `${formId}-reason`,
  iban: `${formId}-iban`,
  bic: `${formId}-bic`,
};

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
