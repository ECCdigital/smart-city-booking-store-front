<template>
  <div
    class="flex flex-col gap-8 rounded-md bg-gray-50 p-6 dark:bg-gray-900/60 md:p-8"
  >
    <CancellationDateList
      v-for="group in groups.filter(({ dates }) => dates.length > 0)"
      :key="group.name"
      :name="group.name"
      :heading="
        $t(`booking.cancellationConfirmation.series.${group.name}`, {
          count: group.dates.length,
        })
      "
      heading-tag="h2"
      :dates="group.dates"
    />
    <dl v-if="tenantName" class="space-y-1">
      <dt
        class="text-xs font-medium tracking-wide text-gray-600 dark:text-gray-300"
      >
        {{ $t("booking.cancellationRequest.tenant") }}
      </dt>
      <dd class="text-sm font-semibold text-gray-900 dark:text-white">
        {{ tenantName }}
      </dd>
    </dl>
  </div>
</template>

<script setup>
import CancellationDateList from "~/components/cancellation/CancellationDateList.vue";

/** The dates of a series' cancellation request, by what happens to them. */

defineProps({
  /**
   * `name` is the key of its heading below
   * `booking.cancellationConfirmation.series`; a group without dates is left
   * out.
   */
  groups: {
    type: Array,
    required: true,
  },
  tenantName: {
    type: String,
    default: "",
  },
});
</script>
