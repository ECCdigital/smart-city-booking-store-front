<template>
  <!--
    The withdrawal request, laid out like the
    booking status page (`pages/checkout/status.vue`): the booking as a grey
    card with its payment state as a badge, the refund as a hint box and the
    key facts in a grid - a free booking without badge and hint box, its
    amount „Kostenfrei“; below it the refund for a paid booking and an
    optional message to the tenant; on the right a grey side card with the
    actions.
  -->
  <div class="grid gap-4 md:gap-10 lg:grid-cols-[minmax(0,1fr)_18rem]">
    <form
      :id="formId"
      novalidate
      class="flex flex-col gap-4 md:gap-6"
      @submit.prevent="send"
    >
      <article
        aria-labelledby="withdrawal-booking-heading"
        class="rounded-md bg-gray-50 p-6 dark:bg-gray-900/60 md:p-8"
      >
        <span
          v-if="!details.free"
          class="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium"
          :class="
            details.paid
              ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/60 dark:text-emerald-100'
              : 'bg-sky-100 text-sky-900 dark:bg-sky-900/60 dark:text-sky-100'
          "
        >
          <UIcon
            :name="details.paid ? 'i-lucide-banknote' : 'i-lucide-receipt'"
            class="h-3.5 w-3.5"
          />
          {{ paymentBadge }}
        </span>

        <h2
          id="withdrawal-booking-heading"
          class="text-xl font-semibold text-gray-900 dark:text-white md:text-2xl"
          :class="{ 'mt-4': !details.free }"
        >
          {{
            $t("booking.withdrawal.form.bookingTitle", {
              id: details.booking.id,
            })
          }}
        </h2>

        <!-- The objects booked, each on its own line. -->
        <ul
          v-if="details.booking.bookableTitles.length > 0"
          :aria-label="$t('booking.withdrawal.form.offer')"
          class="mt-2 space-y-1 text-base text-gray-700 dark:text-gray-200"
        >
          <li
            v-for="(title, index) in details.booking.bookableTitles"
            :key="index"
            class="flex items-center gap-2"
          >
            <UIcon name="i-lucide-box" class="h-4 w-4 shrink-0 text-primary" />
            {{ title }}
          </li>
        </ul>

        <!-- The payment state and what comes back, up front. -->
        <div
          v-if="!scoped.free"
          class="mt-6 flex items-start gap-2 rounded-xl px-4 py-3 text-sm"
          :class="
            scoped.paid
              ? 'bg-emerald-50 text-emerald-900 ring-1 ring-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-100 dark:ring-emerald-900'
              : 'bg-sky-50 text-sky-900 ring-1 ring-sky-200 dark:bg-sky-950/30 dark:text-sky-100 dark:ring-sky-900'
          "
        >
          <UIcon
            :name="scoped.paid ? 'i-lucide-badge-percent' : 'i-lucide-info'"
            class="mt-0.5 h-4 w-4 shrink-0"
          />
          <p class="leading-6">
            <!-- Only the state and amount bold; the series and the rest not. -->
            <strong class="font-semibold">{{ paymentTitle }}</strong>{{
              paidForSeries ? ` ${paidForSeries}` : ""
            }}. {{ paymentText }}
          </p>
        </div>

        <dl
          class="mt-8 grid gap-x-8 gap-y-4 border-t border-gray-200/80 pt-6 dark:border-gray-800 sm:grid-cols-2"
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
      </article>

      <!-- A date of a series: this one alone, or every date still open. -->
      <section
        v-if="offersSeries"
        aria-labelledby="withdrawal-scope-heading"
        class="flex flex-col gap-4 rounded-md bg-gray-50 p-6 dark:bg-gray-900/60 md:p-8"
      >
        <h2
          id="withdrawal-scope-heading"
          class="text-lg font-semibold text-gray-900 dark:text-white"
        >
          {{ $t("booking.withdrawal.form.scopeHeading") }}
        </h2>
        <URadioGroup
          v-model="scope"
          :legend="$t('booking.withdrawal.form.scopeLegend')"
          :items="scopeItems"
          variant="card"
          color="secondary"
          :disabled="submitting"
          :ui="{
            legend: 'text-sm font-medium mb-2',
            description: 'text-gray-600 dark:text-gray-300',
          }"
        />
      </section>

      <section
        v-if="scoped.paid"
        aria-labelledby="withdrawal-refund-heading"
        class="flex flex-col gap-4 rounded-md bg-gray-50 p-6 dark:bg-gray-900/60 md:p-8"
      >
        <div>
          <h2
            id="withdrawal-refund-heading"
            class="text-lg font-semibold text-gray-900 dark:text-white"
          >
            {{ $t("booking.withdrawal.form.refundHeading") }}
          </h2>
          <p class="mt-1 text-sm text-gray-600 dark:text-gray-300">
            {{ $t("booking.withdrawal.form.requiredNote") }}
          </p>
        </div>

        <UFormField :ui="FIELD_UI" :error="errorOf('refundMethod')">
          <URadioGroup
            :id="ids.refundMethod"
            v-model="form.refundMethod"
            :legend="$t('booking.withdrawal.form.refundLegend')"
            :items="refundItems"
            variant="card"
            color="secondary"
            required
            :disabled="submitting"
            :ui="{
              legend: 'text-sm font-medium mb-2',
              description: 'text-gray-600 dark:text-gray-300',
            }"
          />
        </UFormField>

        <fieldset
          v-if="form.refundMethod === REFUND_METHOD.BANK"
          class="flex flex-col gap-4 rounded-md bg-white p-6 ring-1 ring-gray-200 dark:bg-gray-950 dark:ring-gray-800"
        >
          <legend
            class="float-left mb-1 w-full text-sm font-semibold text-gray-900 dark:text-white"
          >
            {{ $t("booking.withdrawal.form.bankLegend") }}
          </legend>

          <UFormField
            :ui="FIELD_UI"
            :label="$t('booking.withdrawal.form.accountHolder')"
            :error="errorOf('accountHolder')"
            required
          >
            <UInput
              :id="ids.accountHolder"
              v-model="form.accountHolder"
              autocomplete="name"
              required
              :disabled="submitting"
              class="w-full"
            />
          </UFormField>

          <!-- IBAN and BIC share a row where there is room for both. -->
          <div class="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <!-- The example moves under the label as a whole when it does not fit beside it. -->
            <UFormField
              :ui="{
                ...FIELD_UI,
                labelWrapper: 'flex-wrap gap-x-3',
                hint: 'whitespace-nowrap',
              }"
              :label="$t('booking.withdrawal.form.iban')"
              :hint="$t('booking.withdrawal.form.ibanExample')"
              :error="errorOf('iban')"
              required
            >
              <UInput
                :id="ids.iban"
                v-model="iban"
                autocomplete="off"
                spellcheck="false"
                autocapitalize="characters"
                required
                :disabled="submitting"
                class="w-full"
              />
            </UFormField>

            <UFormField
              :ui="FIELD_UI"
              :label="
                $t('booking.withdrawal.form.bic') +
                ' (' +
                $t('common.optional') +
                ')'
              "
              :error="errorOf('bic')"
            >
              <UInput
                :id="ids.bic"
                v-model="bic"
                autocomplete="off"
                spellcheck="false"
                autocapitalize="characters"
                :disabled="submitting"
                class="w-full"
              />
            </UFormField>
          </div>

          <UFormField :ui="FIELD_UI" :error="errorOf('consent')">
            <UCheckbox
              :id="ids.consent"
              v-model="form.consent"
              :label="$t('booking.withdrawal.form.consent')"
              required
              :disabled="submitting"
              :ui="{ label: 'text-sm font-normal' }"
            />
          </UFormField>
        </fieldset>
      </section>

      <div class="rounded-md bg-gray-50 p-6 dark:bg-gray-900/60 md:p-8">
        <UFormField
          :ui="{ ...FIELD_UI, label: 'text-lg font-semibold' }"
          :label="$t('booking.withdrawal.form.message')"
          :help="
            $t('booking.withdrawal.form.messageHelp', {
              max: MESSAGE_MAX_LENGTH,
            })
          "
        >
          <UTextarea
            v-model="form.message"
            :rows="4"
            autoresize
            :maxlength="MESSAGE_MAX_LENGTH"
            :disabled="submitting"
            class="mt-1 w-full"
          />
        </UFormField>
      </div>
    </form>

    <aside class="lg:sticky lg:top-6 lg:self-start">
      <div class="rounded-lg bg-gray-50 px-5 py-6 dark:bg-gray-900/60">
        <!-- What comes back, only where something was paid. -->
        <template v-if="scoped.paid">
          <p class="text-sm font-medium text-gray-600 dark:text-gray-300">
            {{ $t("booking.withdrawal.form.summary") }}
          </p>
          <dl class="mt-2 divide-y divide-gray-200 dark:divide-gray-800">
            <div class="flex items-center justify-between gap-3 py-3">
              <dt class="text-sm text-gray-600 dark:text-gray-300">
                {{ $t("booking.withdrawal.form.refundShare") }}
              </dt>
              <dd class="text-lg font-semibold text-gray-900 dark:text-white">
                100 %
              </dd>
            </div>
            <div
              v-if="scoped.amountEur"
              class="flex items-center justify-between gap-3 py-3"
            >
              <dt class="text-sm text-gray-600 dark:text-gray-300">
                {{ $t("booking.withdrawal.form.refundAmount") }}
              </dt>
              <dd class="text-lg font-semibold text-gray-900 dark:text-white">
                {{ formatPrice(scoped.amountEur) }}
              </dd>
            </div>
          </dl>
        </template>

        <div
          class="flex flex-col gap-3"
          :class="
            scoped.paid
              ? 'mt-4 border-t border-gray-200 pt-6 dark:border-gray-800'
              : ''
          "
        >
          <!-- Announced as soon as it appears; it names no field, the fields do. -->
          <div role="alert" aria-atomic="true">
            <UAlert
              v-if="showErrors && hasErrors"
              color="error"
              variant="soft"
              icon="i-lucide-circle-alert"
              :title="$t('booking.withdrawal.form.errorSummary')"
              :ui="ERROR_ALERT_UI"
            />
            <UAlert
              v-else-if="submitFailed"
              color="error"
              variant="soft"
              icon="i-lucide-circle-x"
              :title="$t('booking.withdrawal.form.failedTitle')"
              :description="$t('booking.withdrawal.form.failedText')"
              :ui="ERROR_ALERT_UI"
            />
          </div>

          <p
            :id="submitHintId"
            class="text-sm text-gray-600 dark:text-gray-300"
          >
            {{ $t("booking.withdrawal.form.submitHint") }}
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
            {{ $t("booking.withdrawal.form.submit") }}
          </UButton>
          <!-- The account pages need a sign-in; a guest from the mail has none. -->
          <template v-if="isLoggedIn">
            <UButton
              color="primary"
              variant="subtle"
              block
              :to="`/account/bookings/${encodeURIComponent(details.booking.id)}`"
              icon="i-lucide-file-text"
            >
              {{ $t("booking.withdrawal.form.toDetails") }}
            </UButton>
            <UButton
              color="primary"
              variant="subtle"
              block
              to="/account/bookings"
              icon="i-lucide-book-marked"
            >
              {{ $t("meta.pages.accountBookings") }}
            </UButton>
          </template>
        </div>
      </div>
    </aside>
  </div>
</template>

<script setup>
import { useBookings } from "~/composables/api/useBookings.js";
import { useFormatting } from "~/composables/utils/useFormatting.js";
import {
  MESSAGE_MAX_LENGTH,
  REFUND_METHOD,
  WITHDRAWAL_FAILURE,
  WITHDRAWAL_SCOPE,
  keptServerErrorsOf,
  offersSeriesWithdrawal,
  resolveWithdrawalFailure,
  withdrawalFormErrorsOf,
  withdrawalRequestBodyOf,
  withdrawalScopeOf,
} from "~/utils/bookingWithdrawal.js";
import { formatIban, maskIban, normalizeBic } from "~/utils/iban.js";
import { useAuthStore } from "~~/stores/auth.js";

/**
 * Sends the withdrawal request for the booking `details` names (as
 * `readWithdrawalForm` reads it). Emits `sent` with what the status shows
 * afterwards, and `failed` with a failure that ends the form (a wrong link,
 * no longer offered, a request already open).
 */

const props = defineProps({
  details: {
    type: Object,
    required: true,
  },
  token: {
    type: String,
    default: "",
  },
});

const emit = defineEmits(["sent", "failed"]);

const { t } = useI18n();
const { formatDateRange, formatPrice } = useFormatting();
const { requestWithdrawal } = useBookings();
const authStore = useAuthStore();
const isLoggedIn = computed(() => authStore.isLoggedIn);
/**
 * The submit button sits in the side card, outside the form it sends. The id
 * comes from the booking, not from `useId()`: that may differ between server
 * and client, and hydration then updates the form's id but not the button's
 * `form`, which leaves the button without a form.
 */
const formId = `withdrawal-form-${props.details.booking.id}`;
const submitHintId = `${formId}-submit-hint`;

/** The fields by id, for the focus on the first one to fix. */
const ids = {
  refundMethod: `${formId}-refund-method`,
  accountHolder: `${formId}-account-holder`,
  iban: `${formId}-iban`,
  bic: `${formId}-bic`,
  consent: `${formId}-consent`,
};
/**
 * Darker reds than the theme's for error text, so it keeps 4.5:1 against
 * the page and the soft alert in both colour modes (WCAG 1.4.3).
 */
const FIELD_UI = { error: "text-red-700 dark:text-red-300" };
const ERROR_ALERT_UI = {
  title: "text-red-800 dark:text-red-200",
  description: "text-red-800 dark:text-red-200",
  icon: "text-red-800 dark:text-red-200",
};
/** The order the focus looks for the first field to fix. */
const FIELD_ORDER = ["refundMethod", "accountHolder", "iban", "bic", "consent"];

const form = reactive({
  refundMethod: null,
  accountHolder: "",
  iban: "",
  bic: "",
  consent: false,
  message: "",
});
const submitting = ref(false);
const submitFailed = ref(false);
const showErrors = ref(false);
/** The backend's own check of a field, until the field changes. */
const serverErrors = ref({});

const tenant = computed(
  () => props.details.tenantName || t("booking.withdrawal.form.tenantFallback"),
);

/** The card's facts, those known only. */
const facts = computed(() => {
  const { booking, tenantName, amountEur, group } = props.details;
  return [
    {
      label: t("booking.withdrawal.form.period"),
      value: formatDateRange(booking.timeBegin, booking.timeEnd),
    },
    { label: t("booking.withdrawal.form.tenant"), value: tenantName },
    {
      label: t("booking.withdrawal.form.amount"),
      value: props.details.free
        ? t("booking.payment.free")
        : amountEur
          ? formatPrice(amountEur)
          : "",
    },
    {
      label: t("booking.withdrawal.form.series"),
      value: group
        ? t("booking.withdrawal.form.group", { count: group.bookingCount })
        : "",
    },
  ].filter((fact) => fact.value);
});

/** The payment state as the card's badge names it. */
const paymentBadge = computed(() =>
  t(
    props.details.paid
      ? "booking.withdrawal.form.paidTitleNoAmount"
      : "booking.withdrawal.form.unpaidTitle",
  ),
);
/** This booking alone, or every date of its series still open. */
const scope = ref(WITHDRAWAL_SCOPE.BOOKING);
const offersSeries = computed(() => offersSeriesWithdrawal(props.details));
/** Paid and amount of what the withdrawal takes. */
const scoped = computed(() => withdrawalScopeOf(props.details, scope.value));
const scopeItems = computed(() => [
  {
    value: WITHDRAWAL_SCOPE.BOOKING,
    label: t("booking.withdrawal.form.scopeBooking"),
    description: t("booking.withdrawal.form.scopeBookingDescription", {
      id: props.details.booking.id,
    }),
  },
  {
    value: WITHDRAWAL_SCOPE.SERIES,
    label: t("booking.withdrawal.form.scopeSeries", {
      count: props.details.group?.withdrawableCount ?? 0,
    }),
    description: t("booking.withdrawal.form.scopeSeriesDescription"),
  },
]);

/** The payment state as the hint box names it, and what comes back. */
const paymentTitle = computed(() => {
  if (!scoped.value.paid) {
    return t("booking.withdrawal.form.unpaidTitle");
  }
  return scoped.value.amountEur
    ? t("booking.withdrawal.form.paidTitle", {
        amount: formatPrice(scoped.value.amountEur),
      })
    : t("booking.withdrawal.form.paidTitleNoAmount");
});
/** Where the series is withdrawn: how many of its dates the amount pays. */
const paidForSeries = computed(() =>
  scope.value === WITHDRAWAL_SCOPE.SERIES && scoped.value.paidCount > 0
    ? t(
        "booking.withdrawal.form.paidForSeries",
        { count: scoped.value.paidCount },
        scoped.value.paidCount,
      )
    : "",
);
const paymentText = computed(() =>
  t(
    scoped.value.paid
      ? "booking.withdrawal.form.paidText"
      : "booking.withdrawal.form.nothingPaid",
  ),
);

const refundItems = computed(() => [
  {
    value: REFUND_METHOD.ORIGINAL,
    label: t("booking.withdrawal.form.refundOriginal"),
    description: t("booking.withdrawal.form.refundOriginalDescription", {
      tenant: tenant.value,
    }),
  },
  {
    value: REFUND_METHOD.BANK,
    label: t("booking.withdrawal.form.refundBank"),
    description: t("booking.withdrawal.form.refundBankDescription", {
      tenant: tenant.value,
    }),
  },
]);

/** The IBAN as typed, kept in groups of four; the BIC upper case. */
const iban = computed({
  get: () => form.iban,
  set: (value) => {
    form.iban = formatIban(value);
  },
});
const bic = computed({
  get: () => form.bic,
  set: (value) => {
    form.bic = normalizeBic(value);
  },
});

const localErrors = computed(() =>
  withdrawalFormErrorsOf(form, { paid: scoped.value.paid }),
);
const hasErrors = computed(
  () =>
    Object.keys(localErrors.value).length > 0 ||
    Object.keys(serverErrors.value).length > 0,
);

/** Shown once the customer has tried to send; then kept up to date. */
function errorOf(field) {
  if (!showErrors.value) return undefined;
  const key = localErrors.value[field] ?? serverErrors.value[field];
  return key ? t(key) : undefined;
}

// Fields that appear with another refund are not marked before the next try.
watch(
  () => form.refundMethod,
  () => {
    showErrors.value = false;
  },
);

// A field the customer changes drops the backend's verdict on it, and so
// do the bank fields once the transfer is no longer chosen, and every
// refund field once the chosen dates are unpaid.
watch(
  () => ({ form: { ...form }, paid: scoped.value.paid }),
  (now, before) => {
    serverErrors.value = keptServerErrorsOf(
      serverErrors.value,
      now.form,
      before?.form,
      { paid: now.paid },
    );
  },
);

async function focusFirstError() {
  await nextTick();
  const errors = { ...serverErrors.value, ...localErrors.value };
  const field = FIELD_ORDER.find((name) => errors[name]);
  if (!field) return;
  const element = document.getElementById(ids[field]);
  // The radio group's root is no control; its checked or first item is.
  const target =
    element?.querySelector?.('[role="radio"][data-state="checked"]') ??
    element?.querySelector?.('[role="radio"]') ??
    element;
  target?.focus?.();
}

async function send() {
  if (submitting.value) return;
  showErrors.value = true;
  submitFailed.value = false;
  if (hasErrors.value) {
    focusFirstError();
    return;
  }

  submitting.value = true;
  try {
    await requestWithdrawal(
      props.details.booking.tenantId,
      props.details.booking.id,
      withdrawalRequestBodyOf(form, {
        paid: scoped.value.paid,
        token: props.token,
        scope: scope.value,
      }),
    );
    emit("sent", {
      timeCreated: Date.now(),
      refundMethod: scoped.value.paid ? form.refundMethod : null,
      ibanMasked:
        scoped.value.paid && form.refundMethod === REFUND_METHOD.BANK
          ? maskIban(form.iban)
          : "",
    });
  } catch (error) {
    const failure = resolveWithdrawalFailure(error);
    if (failure?.kind === WITHDRAWAL_FAILURE.FIELD) {
      serverErrors.value = {
        ...serverErrors.value,
        [failure.field]: failure.messageKey,
      };
      focusFirstError();
    } else if (failure) {
      emit("failed", failure.kind);
    } else {
      submitFailed.value = true;
    }
  } finally {
    submitting.value = false;
  }
}
</script>
