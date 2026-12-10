<template>
  <!--
    An open withdrawal request, laid out like the booking status page: a grey
    card with the state as a badge, when it came in, that the tenant checks
    it, and the refund chosen with no more of the IBAN than its last four
    characters; the actions in a grey side card. Right after sending, the
    heading takes the focus so that screen readers start here (`focus()`);
    the card is a status message.
  -->
  <div class="grid gap-4 md:gap-10 lg:grid-cols-[minmax(0,1fr)_18rem]">
    <article
      role="status"
      aria-labelledby="withdrawal-status-heading"
      class="rounded-md bg-gray-50 p-6 dark:bg-gray-900/60 md:p-8"
    >
      <span
        class="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-900 dark:bg-amber-900/60 dark:text-amber-100"
      >
        <UIcon name="i-lucide-hourglass" class="h-3.5 w-3.5" />
        {{ $t("booking.withdrawal.openRequestShort") }}
      </span>

      <h2
        id="withdrawal-status-heading"
        ref="heading"
        tabindex="-1"
        class="mt-4 rounded text-xl font-semibold text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:text-white md:text-2xl"
      >
        {{ title }}
      </h2>

      <p class="mt-3 text-sm leading-7 text-gray-600 dark:text-gray-300">
        {{ $t("booking.withdrawal.status.text", { tenant }) }}
        <template v-if="justSent">
          {{ " " + $t("booking.withdrawal.status.confirmationMail") }}
        </template>
      </p>

      <div
        v-if="refundLine"
        class="mt-6 flex items-start gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900 ring-1 ring-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-100 dark:ring-emerald-900"
      >
        <UIcon name="i-lucide-banknote" class="mt-0.5 h-4 w-4 shrink-0" />
        <p class="leading-6">{{ refundLine }}</p>
      </div>

      <p
        v-if="details?.booking?.id"
        class="mt-5 text-sm text-gray-600 dark:text-gray-300"
      >
        {{ $t("booking.withdrawal.form.number") }}:
        <span class="font-mono font-semibold text-gray-800 dark:text-gray-100">
          #{{ details.booking.id }}
        </span>
      </p>
    </article>

    <aside class="lg:sticky lg:top-6 lg:self-start">
      <div
        class="flex flex-col gap-3 rounded-lg bg-gray-50 px-5 py-6 dark:bg-gray-900/60"
      >
        <!-- The account pages need a sign-in; a guest gets the start page. -->
        <template v-if="showBookingsLink">
          <UButton
            v-if="details?.booking?.id"
            :to="`/account/bookings/${encodeURIComponent(details.booking.id)}`"
            color="primary"
            block
            icon="i-lucide-file-text"
            :style="{ color: 'var(--ui-primary-contrast)' }"
          >
            {{ $t("booking.withdrawal.form.toDetails") }}
          </UButton>
          <UButton
            to="/account/bookings"
            color="primary"
            :variant="details?.booking?.id ? 'subtle' : 'solid'"
            block
            icon="i-lucide-book-marked"
            :style="
              details?.booking?.id
                ? undefined
                : { color: 'var(--ui-primary-contrast)' }
            "
          >
            {{ $t("booking.withdrawal.status.toBookings") }}
          </UButton>
        </template>
        <UButton
          v-else
          to="/"
          color="primary"
          variant="subtle"
          block
          icon="i-lucide-home"
        >
          {{ $t("common.home") }}
        </UButton>
      </div>
    </aside>
  </div>
</template>

<script setup>
import { useFormatting } from "~/composables/utils/useFormatting.js";
import { REFUND_METHOD } from "~/utils/bookingWithdrawal.js";
import { ibanEndingOf } from "~/utils/iban.js";

const props = defineProps({
  /** `{ timeCreated, refundMethod, ibanMasked }` */
  request: {
    type: Object,
    required: true,
  },
  /** The form's view of the booking (`readWithdrawalForm`), where known. */
  details: {
    type: Object,
    default: null,
  },
  /** Sent just now: the confirmation mail is mentioned. */
  justSent: {
    type: Boolean,
    default: false,
  },
  showBookingsLink: {
    type: Boolean,
    default: false,
  },
});

const { t } = useI18n();
const { formatDay } = useFormatting();
const heading = useTemplateRef("heading");

const tenant = computed(
  () =>
    props.details?.tenantName || t("booking.withdrawal.form.tenantFallback"),
);

const title = computed(() => {
  const time = props.request.timeCreated;
  return time
    ? t("booking.withdrawal.status.title", {
        date: formatDay(time),
      })
    : t("booking.withdrawal.status.titleNoDate");
});

const refundLine = computed(() => {
  switch (props.request.refundMethod) {
    case REFUND_METHOD.ORIGINAL:
      return t("booking.withdrawal.status.refundOriginal");
    case REFUND_METHOD.BANK: {
      const ending = ibanEndingOf(props.request.ibanMasked);
      return ending
        ? t("booking.withdrawal.status.refundBank", { ending })
        : t("booking.withdrawal.status.refundBankNoIban");
    }
    default:
      return "";
  }
});

defineExpose({
  focus: () => heading.value?.focus(),
});
</script>
