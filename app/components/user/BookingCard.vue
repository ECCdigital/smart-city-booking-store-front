<template>
  <div
    class="flex flex-col cursor-pointer"
    :class="[
      bookingCardClasses,
      isActive
        ? 'border-2 border-primary/60 shadow-primary/20'
        : 'border border-gray-200 dark:border-gray-700',
    ]"
    @click="openDetails()"
  >
    <!-- title and booking-id -->
    <div class="mb-3 h-1/3">
      <div class="flex justify-between">
        <div class="flex">
          <div
            class="text-xs bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 px-2 py-1 rounded-full"
          >
            #{{ booking.id }}
          </div>
          <!-- Part of a series -->
          <UTooltip
            v-if="booking.series"
            :text="
              $t('booking.series.tooltip', {
                count: booking.series.bookingCount,
              })
            "
          >
            <span
              class="flex items-center ml-1 text-gray-500 dark:text-gray-400"
              @click.stop
            >
              <UIcon
                name="i-lucide-repeat"
                class="w-4 h-4"
                :aria-label="$t('booking.series.label')"
              />
            </span>
          </UTooltip>
          <div
            v-if="isActive"
            class="bg-primary/60 text-gray-800 dark:text-gray-200 text-xs font-semibold px-2 py-1 rounded-full"
          >
            {{ $t("booking.active") }}
          </div>
        </div>
        <div @click.stop>
          <UDropdownMenu
            v-if="actionOptions && actionOptions.length"
            :items="actionOptions"
            :content="{
              align: 'end',
            }"
            :ui="menuUi"
          >
            <!-- The withdrawal's hint is its tooltip, not a description. It
                 opens after a delay on hover and when the entry has the
                 keyboard focus; screen readers get it at once through
                 `aria-describedby`. -->
            <template #withdrawal-label="{ item }">
              <UTooltip
                v-model:open="withdrawalHintOpen"
                :delay-duration="WITHDRAWAL_HINT_DELAY_MS"
                :text="item.hint"
                :content="{ side: 'left', sideOffset: 12 }"
                :ui="{
                  content: 'h-auto max-w-xs items-start py-1.5',
                  text: 'whitespace-normal',
                }"
              >
                <span ref="withdrawalLabel" class="block">
                  {{ item.label }}
                </span>
              </UTooltip>
              <span :id="withdrawalHintId" hidden>
                {{ item.hint }}
              </span>
            </template>
            <UButton
              icon="i-lucide-ellipsis-vertical"
              :aria-label="$t('booking.actionsFor', { id: booking.id })"
              class="rounded-3xl"
              variant="soft"
              color="neutral"
            />
          </UDropdownMenu>
          <BookingCancellationDialog
            v-model:open="cancellationOpen"
            :booking="booking"
          />
        </div>
      </div>

      <h3 class="font-semibold text-gray-900 dark:text-white line-clamp-2">
        {{ bookingTitle }}
      </h3>
    </div>

    <div class="flex flex-col flex-1 justify-between md:mb-2">
      <!-- Zeitraum -->
      <div
        v-if="bookingTimeSlot"
        class="flex items-center text-xs text-gray-500 dark:text-gray-400"
      >
        <UIcon name="i-lucide-clock" class="w-4 h-4 mr-1" />
        <span v-if="isEvent && !booking.timeBegin && !booking.timeEnd">
          {{ $t("booking.eventTime") }}
        </span>
        <span v-else> {{ $t("filter.period") }} </span>
      </div>
      <div class="text-lg text-primary font-semibold leading-tight h-14">
        {{ bookingTimeSlot }}
      </div>

      <!-- Status -->
      <div class="flex flex-wrap gap-2 mb-3">
        <BookingStatusChip :booking="booking" />
        <BookingPayedChip v-if="!isFree" :booking="booking" />
        <BookingOpenCancellationRequestChip :booking="booking" short-mode />
        <BookingOpenWithdrawalRequestChip :booking="booking" short-mode />
        <MissingProofsChip :booking="booking" />
      </div>

      <!-- Zusatzinformationen -->
      <div class="space-y-1">
        <div class="text-sm text-gray-500 dark:text-gray-400">
          {{ $t("booking.priceLabel") }}
          <span class="font-medium text-gray-700 dark:text-gray-200">
            {{ bookingPrice }}
          </span>
        </div>

        <div class="text-sm text-gray-500 dark:text-gray-400">
          {{ $t("booking.bookedAt") }} {{ booking.displayBookingDate }}
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import BookingStatusChip from "~/components/user/bookings/BookingStatusChip.vue";
import BookingPayedChip from "~/components/user/bookings/BookingPayedChip.vue";
import BookingCancellationDialog from "~/components/user/bookings/BookingCancellationDialog.vue";
import BookingOpenCancellationRequestChip from "~/components/user/bookings/BookingOpenCancellationRequestChip.vue";
import BookingOpenWithdrawalRequestChip from "~/components/user/bookings/BookingOpenWithdrawalRequestChip.vue";
import MissingProofsChip from "~/components/user/proofs/MissingProofsChip.vue";
import { useFormatting } from "~/composables/utils/useFormatting.js";
import { useTenantRoute } from "~/composables/useTenantRoute";
import { useIcalDownload } from "~/composables/api/useIcalDownload.js";
import { isFreeBooking, isLiveBooking } from "~/utils/bookingStatus.js";
import {
  customerUploadFieldsOf,
  hasPendingProofs,
  proofPageLink,
} from "~/utils/customerUploads.js";
import {
  CANCELLATION_AVAILABILITY,
  cancellationAvailabilityOf,
  cancellationContactHintOf,
  openCancellationRequestOf,
} from "~/utils/bookingCancellation.js";
import { useEventListener } from "@vueuse/core";
import { withdrawalMenuItemOf } from "~/utils/bookingWithdrawal.js";

const { t } = useI18n();

const props = defineProps({
  booking: {
    type: Object,
    default: () => ({
      id: 0,
      objectName: "",
      from: "",
      to: "",
      price: 0,
      bookingStatus: "pending",
      paymentStatus: "unpaid",
    }),
  },
});
const { tenantPath } = useTenantRoute();

const isFree = computed(() => isFreeBooking(props.booking));

const bookingPrice = computed(() => {
  if (isFree.value) {
    return t("booking.payment.free");
  }
  return formatPrice(props.booking.priceEur);
});

const { formatDate, formatDay, formatTime, formatPrice } = useFormatting();

const currentTime = ref(new Date().getTime());
const isActive = computed(() => {
  if (!isLiveBooking(props.booking)) {
    return false;
  }
  if (props.booking.timeBegin && props.booking.timeEnd) {
    return (
      currentTime.value >= props.booking.timeBegin &&
      currentTime.value <= props.booking.timeEnd
    );
  }

  return false;
});

const { downloadBookingIcal } = useIcalDownload();

/**
 * The direct cancellation. The option stays on every live booking whose
 * end has not passed; it is greyed with the tenant's contact hint where the
 * policy forbids it.
 */
const cancellationOpen = ref(false);
const cancellation = computed(() => cancellationAvailabilityOf(props.booking));
const cancellationNote = computed(() => {
  if (cancellation.value === CANCELLATION_AVAILABILITY.BLOCKED) {
    return (
      cancellationContactHintOf(props.booking) ||
      t("booking.cancellation.blockedDefault")
    );
  }
  if (openCancellationRequestOf(props.booking)) {
    return t("booking.cancellation.openRequestShort");
  }
  return undefined;
});

/**
 * The entry under the pointer or the keyboard focus is filled with a tint of
 * the primary colour and framed by a 2px ring in it: the ring changes the
 * entry's shape, not only its colour. Forced colours get a system outline.
 */
const menuUi = {
  content: "w-60 ring-0 shadow-lg glass",
  itemLeadingIcon: "mt-1 group-data-highlighted:text-primary",
  itemDescription: "whitespace-normal",
  item: "before:bg-transparent data-highlighted:before:bg-primary/10 data-highlighted:before:ring-2 data-highlighted:before:ring-inset data-highlighted:before:ring-primary forced-colors:data-highlighted:outline-2 forced-colors:data-highlighted:outline-[Highlight]",
};

/**
 * The withdrawal's tooltip, shown after a delay so that passing over the
 * menu does not flash it. A menu entry, not its label, takes the keyboard
 * focus, so the tooltip also opens - after the same delay - while the focus
 * rests on the entry that holds the label.
 */
const WITHDRAWAL_HINT_DELAY_MS = 700;
const withdrawalHintId = useId();
const withdrawalHintOpen = ref(false);
const withdrawalLabel = useTemplateRef("withdrawalLabel");
let withdrawalHintTimer = null;
useEventListener(globalThis.document, "focusin", (event) => {
  clearTimeout(withdrawalHintTimer);
  const label = withdrawalLabel.value;
  const onWithdrawal =
    !!label && event.target instanceof Element && event.target.contains(label);
  if (!onWithdrawal) {
    withdrawalHintOpen.value = false;
    return;
  }
  withdrawalHintTimer = setTimeout(() => {
    withdrawalHintOpen.value = true;
  }, WITHDRAWAL_HINT_DELAY_MS);
});
onBeforeUnmount(() => clearTimeout(withdrawalHintTimer));

const actionOptions = computed(() => {
  const options = [];

  if (isEvent.value || (props.booking.timeBegin && props.booking.timeEnd)) {
    options.push({
      label: t("booking.downloadAppointment"),
      icon: "i-lucide-calendar-arrow-down",
      onSelect: onDownloadIcal,
    });
  }

  // Proofs asked for: to the page „Nachweise
  // einreichen“ at the whole booking, marked, while a field is not checked,
  // else to the details, whose section
  // „Nachweise“ shows the checked ones.
  if (customerUploadFieldsOf(props.booking).length > 0) {
    options.push({
      label: t("customerUploads.manage"),
      icon: "i-lucide-file-check",
      onSelect: () =>
        useRouter().push(
          hasPendingProofs(props.booking)
            ? proofPageLink(props.booking.id, null, tenantPath)
            : { path: tenantPath(`/account/bookings/${props.booking.id}`) },
        ),
    });
  }

  if (cancellation.value !== CANCELLATION_AVAILABILITY.HIDDEN) {
    options.push({
      label: t("booking.cancellation.action"),
      icon: "i-lucide-calendar-x",
      description: cancellationNote.value,
      disabled: cancellation.value === CANCELLATION_AVAILABILITY.BLOCKED,
      onSelect: () => {
        cancellationOpen.value = true;
      },
    });
  }

  const withdrawal = withdrawalMenuItemOf(props.booking, t);
  if (withdrawal) {
    options.push({ ...withdrawal, "aria-describedby": withdrawalHintId });
  }

  return options;
});

const bookingTitle = computed(() => {
  if (props.booking.bookableItems && props.booking.bookableItems.length > 0) {
    return props.booking.bookableItems
      .map((item) => item._bookableUsed.title)
      .join(", ");
  }
  return props.booking.objectName;
});

function isSameCalendarDay(startDate, endDate) {
  return (
    startDate.getFullYear() === endDate.getFullYear() &&
    startDate.getMonth() === endDate.getMonth() &&
    startDate.getDate() === endDate.getDate()
  );
}

const bookingTimeSlot = computed(() => {
  const startTime =
    props.booking.timeBegin && props.booking.timeEnd
      ? props.booking.timeBegin
      : props.booking.eventBegin && props.booking.eventEnd
        ? props.booking.eventBegin
        : null;

  const endTime =
    props.booking.timeBegin && props.booking.timeEnd
      ? props.booking.timeEnd
      : props.booking.eventBegin && props.booking.eventEnd
        ? props.booking.eventEnd
        : null;

  if (startTime && endTime) {
    const startDate = new Date(startTime);
    const endDate = new Date(endTime);

    if (isSameCalendarDay(startDate, endDate)) {
      return (
        formatDay(startDate, { year: "2-digit" }) +
        ", " +
        formatTime(startDate) +
        " - " +
        formatTime(endDate)
      );
    }

    return formatDate(startTime) + " - " + formatDate(endTime);
  }

  return null;
});

//events
const isEvent = computed(() => {
  return props.booking.bookableItems?.[0]?._bookableUsed?.eventId || false;
});

const bookingCardClasses =
  "bg-white dark:bg-gray-800 shadow-md rounded-lg p-4 my-2 hover:shadow-lg transition-shadow";

function openDetails() {
  const router = useRouter();
  router.push({ path: `/account/bookings/${props.booking.id}` });
}
function onDownloadIcal() {
  downloadBookingIcal(props.booking.id, props.booking.tenantId);
}
</script>
