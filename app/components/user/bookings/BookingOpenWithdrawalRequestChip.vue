<template>
  <!--
    An open withdrawal request: it came in on a
    day and the tenant checks it. The booking stays booked meanwhile.
    Renders nothing otherwise.
  -->
  <div
    v-if="request"
    class="flex items-center px-3 py-1 rounded-full text-xs font-medium bg-sky-100 text-sky-900 dark:bg-sky-900 dark:text-sky-100"
  >
    <UIcon name="i-lucide-hourglass" class="w-4 h-4 mr-1 shrink-0" />
    {{ label }}
  </div>
</template>

<script setup>
import { useFormatting } from "~/composables/utils/useFormatting.js";
import { openWithdrawalRequestOf } from "~/utils/bookingWithdrawal.js";

const props = defineProps({
  booking: {
    type: Object,
    required: true,
  },
  shortMode: {
    type: Boolean,
    default: false,
  },
});

const { t } = useI18n();
const { formatDay } = useFormatting();

const request = computed(() => openWithdrawalRequestOf(props.booking));

const label = computed(() => {
  const time = request.value?.timeCreated;
  if (props.shortMode || !time) {
    return t("booking.withdrawal.openRequestShort");
  }
  return t("booking.withdrawal.openRequestOn", {
    date: formatDay(time),
  });
});
</script>
