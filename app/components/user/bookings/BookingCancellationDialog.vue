<template>
  <!--
    One body, two frames: a modal from `sm` up, a sheet sliding up from the
    bottom edge below it, like the door panel on the mobile key page. Both
    take the same props and slots. Closed, neither renders anything, so the
    server's choice (no window width) never clashes with the client's.
  -->
  <component
    :is="overlay"
    v-model:open="open"
    :title="title"
    :description="subtitle"
    :dismissible="!submitting"
    v-bind="overlayProps"
  >
    <template #body>
      <!-- Two bars under the header: which of the two steps this is. -->
      <div
        v-if="outcome !== OUTCOME.POLICY"
        class="flex gap-1.5 w-full mb-5"
        aria-hidden="true"
      >
        <span
          class="h-1 flex-1 rounded-full"
          :class="
            stepsDone >= 1 ? 'bg-secondary' : 'bg-gray-200 dark:bg-gray-700'
          "
        />
        <span
          class="h-1 flex-1 rounded-full"
          :class="
            stepsDone >= 2 ? 'bg-secondary' : 'bg-gray-200 dark:bg-gray-700'
          "
        />
      </div>

      <!-- Outcomes: the booking is cancelled, or the backend refused it for good. -->
      <div
        v-if="outcome === OUTCOME.CANCELLED"
        class="flex flex-col items-center text-center gap-2 py-3"
      >
        <span
          class="w-12 h-12 rounded-full flex items-center justify-center bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-200"
        >
          <UIcon name="i-lucide-check" class="w-6 h-6" />
        </span>
        <p class="text-sm text-gray-600 dark:text-gray-300 max-w-sm mt-1">
          <i18n-t :keypath="doneTextKey" scope="global">
            <template #refund>
              <b>{{ formatPrice(preview.data?.refundAmountEur) }}</b>
            </template>
            <template #fee>
              <b>{{ formatPrice(preview.data?.cancellationFeeEur) }}</b>
            </template>
            <template #mail>
              <b>{{ mail }}</b>
            </template>
          </i18n-t>
        </p>
      </div>

      <div
        v-else-if="outcome === OUTCOME.POLICY"
        class="flex flex-col items-center text-center gap-2 py-3"
      >
        <span
          class="w-12 h-12 rounded-full flex items-center justify-center bg-amber-100 text-amber-700 dark:bg-amber-900 dark:text-amber-200"
        >
          <UIcon name="i-lucide-ban" class="w-6 h-6" />
        </span>
        <h3 class="font-semibold mt-1">
          {{ $t("booking.cancellation.blockedTitle") }}
        </h3>
        <p class="text-sm text-gray-600 dark:text-gray-300 max-w-sm">
          {{ $t("booking.cancellation.blockedText", { tenant: tenantName }) }}
        </p>
        <p
          class="text-sm text-gray-700 dark:text-gray-200 bg-gray-100 dark:bg-gray-800 rounded-md px-3 py-2 mt-1 max-w-sm"
        >
          {{ contactHint || $t("booking.cancellation.blockedDefault") }}
        </p>
      </div>

      <div
        v-else-if="outcome === OUTCOME.GONE"
        class="flex flex-col items-center text-center gap-2 py-3"
      >
        <span
          class="w-12 h-12 rounded-full flex items-center justify-center bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-200"
        >
          <UIcon name="i-lucide-circle-x" class="w-6 h-6" />
        </span>
        <h3 class="font-semibold mt-1">
          {{ $t("booking.cancellation.goneTitle") }}
        </h3>
        <p class="text-sm text-gray-600 dark:text-gray-300 max-w-sm">
          {{ $t("booking.cancellation.goneText") }}
        </p>
      </div>

      <!-- Step 1: the booking and what the backend would refund now. -->
      <div v-else-if="step === 1" class="flex flex-col gap-5">
        <div class="flex justify-between items-start gap-3">
          <div>
            <p class="text-lg font-bold tabular-nums text-primary">
              #{{ booking.id }}
            </p>
            <p class="font-medium mt-0.5">{{ bookingTitle }}</p>
            <p v-if="period" class="text-sm text-gray-500 dark:text-gray-400">
              {{ period }}
            </p>
          </div>
          <BookingPayedChip
            v-if="!isFree"
            :booking="booking"
            class="shrink-0"
          />
        </div>

        <p v-if="isFree" class="text-sm text-gray-600 dark:text-gray-300">
          {{ $t("booking.cancellation.freeBooking") }}
        </p>

        <CancellationRefundSummary
          v-else-if="preview.loading || preview.data"
          :preview="preview.data"
          :loading="preview.loading"
          :paid="isPaid"
          :tenant-name="tenantName"
          :note="$t('booking.cancellation.finalAmountReceipt')"
        />

        <UAlert
          v-else
          color="warning"
          variant="soft"
          icon="i-lucide-triangle-alert"
          :title="
            $t(
              isPaid
                ? 'booking.cancellation.previewFailedTitle'
                : 'booking.cancellation.previewFailedTitleUnpaid',
            )
          "
          :description="
            $t(
              isPaid
                ? 'booking.cancellation.previewFailedText'
                : 'booking.cancellation.previewFailedTextUnpaid',
              { amount: formatPrice(booking.priceEur), tenant: tenantName },
            )
          "
          :actions="[
            {
              label: $t('booking.cancellation.recalculate'),
              icon: 'i-lucide-refresh-cw',
              color: 'warning',
              variant: 'link',
              onClick: loadPreview,
            },
          ]"
        />
      </div>

      <!-- Step 2: the reason, bank details for a paid booking, the consequence. -->
      <div v-else class="flex flex-col gap-5">
        <div
          v-if="preview.data && (isPaid || figures.feeDue)"
          class="flex justify-between items-center text-sm rounded-md px-3.5 py-2.5"
          :class="
            figures.feeDue
              ? 'bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200'
              : 'bg-gray-100 dark:bg-gray-800'
          "
        >
          <span>
            {{
              $t(
                isPaid
                  ? "booking.cancellation.expectedRefund"
                  : "booking.cancellation.dueNow",
              )
            }}
          </span>
          <b class="tabular-nums">{{ formatPrice(figures.total.amountEur) }}</b>
        </div>

        <UAlert
          v-if="submitFailed"
          color="error"
          variant="soft"
          icon="i-lucide-circle-x"
          :title="$t('booking.cancellation.failedTitle')"
          :description="$t('booking.cancellation.failedText')"
        />

        <CancellationReasonField
          v-model="form.reason"
          :error="reasonError"
          :disabled="submitting"
          @update:model-value="reasonTouched = true"
        />

        <CancellationBankFields
          v-if="isPaid"
          :form="form"
          :tenant-name="tenantName"
          :errors="{ iban: errorOf('iban'), bic: errorOf('bic') }"
          :disabled="submitting"
        />

        <p class="flex gap-2.5 text-sm text-gray-600 dark:text-gray-300">
          <UIcon
            name="i-lucide-triangle-alert"
            class="w-4.5 h-4.5 shrink-0 mt-0.5 text-gray-500"
          />
          <span>
            <i18n-t keypath="booking.cancellation.immediateNote" scope="global">
              <template #mail>
                <b>{{ mail }}</b>
              </template>
            </i18n-t>
            <template v-if="hasOpenRequest">
              <p>{{ " " + $t("booking.cancellation.openRequestResolved") }}</p>
            </template>
            <template v-if="hasOpenWithdrawal">
              {{ " " + $t("booking.cancellation.openWithdrawalResolved") }}
            </template>
          </span>
        </p>
      </div>
    </template>

    <template #footer>
      <template v-if="outcome">
        <UButton color="primary" @click="close">
          {{ $t("booking.cancellation.close") }}
        </UButton>
      </template>

      <template v-else-if="step === 1">
        <UButton color="neutral" variant="outline" @click="close">
          {{ $t("common.cancel") }}
        </UButton>
        <UButton color="primary" :disabled="preview.loading" @click="step = 2">
          {{
            preview.data || isFree
              ? $t("booking.cancellation.next")
              : $t("booking.cancellation.nextAnyway")
          }}
        </UButton>
      </template>

      <template v-else>
        <UButton
          color="neutral"
          variant="outline"
          icon="i-lucide-arrow-left"
          class="mr-auto"
          :disabled="submitting"
          @click="step = 1"
        >
          {{ $t("booking.cancellation.back") }}
        </UButton>
        <UButton
          color="error"
          :loading="submitting"
          :disabled="submitting || !!errors.iban || !!errors.bic"
          @click="send"
        >
          {{ $t("booking.cancellation.confirm") }}
        </UButton>
      </template>
    </template>
  </component>
</template>

<script setup>
import CancellationBankFields from "~/components/cancellation/CancellationBankFields.vue";
import CancellationReasonField from "~/components/cancellation/CancellationReasonField.vue";
import CancellationRefundSummary from "~/components/cancellation/CancellationRefundSummary.vue";
import BookingPayedChip from "~/components/user/bookings/BookingPayedChip.vue";
import { useBookings } from "~/composables/api/useBookings.js";
import { useBreakpointCheck } from "~/composables/utils/useBreakpointCheck.js";
import { useFormatting } from "~/composables/utils/useFormatting.js";
import { useResponsiveOverlay } from "~/composables/utils/useResponsiveOverlay.js";
import { useAuthStore } from "~~/stores/auth";
import { useBookingStore } from "~~/stores/bookings.js";
import {
  CANCELLATION_FAILURE,
  cancellationContactHintOf,
  openCancellationRequestOf,
  resolveCancellationFailure,
} from "~/utils/bookingCancellation.js";
import { isFreeBooking, isSettledBooking } from "~/utils/bookingStatus.js";
import { openWithdrawalRequestOf } from "~/utils/bookingWithdrawal.js";
import {
  cancellationBodyOf,
  cancellationFormErrorsOf,
  emptyCancellationForm,
} from "~/utils/cancellationForm.js";
import { refundFiguresOf } from "~/utils/cancellationRefund.js";

/**
 * The direct cancellation in two steps: first the refund the backend would
 * grant now, then the reason (mandatory) and, for a paid booking, how the
 * refund reaches the customer.
 */

const OUTCOME = Object.freeze({
  CANCELLED: "cancelled",
  POLICY: CANCELLATION_FAILURE.POLICY,
  GONE: CANCELLATION_FAILURE.GONE,
});

const props = defineProps({
  booking: {
    type: Object,
    required: true,
  },
});

const open = defineModel("open", { type: Boolean, default: false });

const { t } = useI18n();
const { isGreaterThanSm } = useBreakpointCheck();

const { overlay, overlayProps } = useResponsiveOverlay(isGreaterThanSm, {
  title: "font-bold",
  footer: "justify-end",
});
const { formatDate, formatPrice } = useFormatting();
const { getBookingTenant } = useTenant();
const { getCancellationRefundPreview, cancelBooking } = useBookings();
const authStore = useAuthStore();
const bookingStore = useBookingStore();

const step = ref(1);
const outcome = ref(null);
const submitting = ref(false);
const submitFailed = ref(false);
const reasonTouched = ref(false);
const preview = reactive({ loading: false, data: null });
const form = reactive(emptyCancellationForm());

const isFree = computed(() => isFreeBooking(props.booking));
/**
 * Money has flowed: only then is there a refund and somewhere for it to go.
 * A priced booking that is not paid yet (requested, payment due) gets no
 * refund; the preview still matters for it, because the fee the tiers name
 * stays due and has to be paid after the cancellation.
 */
const isPaid = computed(() => !isFree.value && isSettledBooking(props.booking));
/** The refund, or unpaid the fee the tiers leave to pay (`feeDue`). */
const figures = computed(() =>
  refundFiguresOf(preview.data, { paid: isPaid.value }),
);
/**
 * The success text, chosen when the cancellation succeeds: the reload that
 * follows turns the booking non-live while the text is still showing.
 */
const doneTextKey = ref("");
function doneTextKeyNow() {
  if (isFree.value) return "booking.cancellation.doneText";
  if (figures.value.feeDue) return "booking.cancellation.doneTextFeeDue";
  if (isPaid.value && preview.data)
    return "booking.cancellation.doneTextRefund";
  return "booking.cancellation.doneTextPriced";
}

const tenantName = computed(
  () => getBookingTenant(props.booking)?.name || t("account.unknownTenant"),
);
const contactHint = computed(() => cancellationContactHintOf(props.booking));
/** Read when the dialog opens: the cancellation settles the open request. */
const hasOpenRequest = ref(false);
/** Read when the dialog opens: the cancellation ends an open withdrawal request. */
const hasOpenWithdrawal = ref(false);
const mail = computed(
  () => props.booking.mail || authStore.getUser?.email || "",
);

const bookingTitle = computed(() => {
  const items = props.booking.bookableItems;
  if (Array.isArray(items) && items.length > 0) {
    return items
      .map((item) => item._bookableUsed?.title)
      .filter(Boolean)
      .join(", ");
  }
  return props.booking.objectName || t("booking.unknownBookable");
});

const period = computed(() => {
  const begin = props.booking.timeBegin ?? props.booking.eventBegin;
  const end = props.booking.timeEnd ?? props.booking.eventEnd;
  return begin && end ? `${formatDate(begin)} – ${formatDate(end)}` : "";
});

const errors = computed(() =>
  cancellationFormErrorsOf(form, { paid: isPaid.value }),
);
function errorOf(field) {
  const key = errors.value[field];
  return key ? t(key) : undefined;
}
/** Shown once the customer has touched the field or tried to send. */
const reasonError = computed(() =>
  reasonTouched.value ? errorOf("reason") : undefined,
);

const stepsDone = computed(() => (outcome.value ? 2 : step.value));

const title = computed(() =>
  outcome.value === OUTCOME.CANCELLED
    ? t("booking.cancellation.doneTitle")
    : t("booking.cancellation.title"),
);
const subtitle = computed(() => {
  switch (outcome.value) {
    case OUTCOME.CANCELLED:
      return t("booking.cancellation.doneSubtitle");
    case OUTCOME.POLICY:
      return t("booking.cancellation.blockedSubtitle");
    default:
      return step.value === 1
        ? t("booking.cancellation.stepRefund")
        : t("booking.cancellation.stepDetails");
  }
});

async function loadPreview() {
  if (isFree.value) return;
  preview.loading = true;
  preview.data = null;
  try {
    preview.data = await getCancellationRefundPreview(
      props.booking.tenantId,
      props.booking.id,
    );
  } catch {
    // The alert in step 1 says so; the cancellation stays possible.
  } finally {
    preview.loading = false;
  }
}

function reset() {
  step.value = 1;
  outcome.value = null;
  doneTextKey.value = "";
  hasOpenRequest.value = openCancellationRequestOf(props.booking) !== null;
  hasOpenWithdrawal.value = openWithdrawalRequestOf(props.booking) !== null;
  submitting.value = false;
  submitFailed.value = false;
  reasonTouched.value = false;
  preview.loading = false;
  preview.data = null;
  Object.assign(form, emptyCancellationForm());
}

async function send() {
  reasonTouched.value = true;
  if (submitting.value || Object.keys(errors.value).length > 0) {
    return;
  }
  submitting.value = true;
  submitFailed.value = false;
  try {
    await cancelBooking(
      props.booking.tenantId,
      props.booking.id,
      cancellationBodyOf(form, { paid: isPaid.value }),
    );
    doneTextKey.value = doneTextKeyNow();
    outcome.value = OUTCOME.CANCELLED;
    reloadBookings();
  } catch (error) {
    const failure = resolveCancellationFailure(error);
    if (failure === CANCELLATION_FAILURE.REASON) {
      // The backend's own check lands on the field, like the local one.
      form.reason = "";
    } else if (failure) {
      outcome.value = failure;
      if (failure === CANCELLATION_FAILURE.GONE) {
        reloadBookings();
      }
    } else {
      submitFailed.value = true;
    }
  } finally {
    submitting.value = false;
  }
}

function close() {
  open.value = false;
}

/**
 * Right after a cancellation, or a 409 or 404, the bookings reload while
 * the dialog still shows the outcome, so the list and the details hold the
 * backend's state however the dialog is left. The details read the store;
 * the list page refreshes its own async data on top.
 */
async function reloadBookings() {
  await bookingStore.fetchBookings({ force: true });
  await refreshNuxtData("bookings");
}

watch(open, (isOpen) => {
  if (isOpen) {
    reset();
    loadPreview();
  }
});
</script>

<style scoped></style>
