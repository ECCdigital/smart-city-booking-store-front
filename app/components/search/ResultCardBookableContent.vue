<template>
  <div
    id="body"
    class="p-2 text-gray-800 dark:text-gray-100"
    :class="mapDetailMode ? '' : 'flex flex-wrap content-between h-full'"
  >
    <div class="w-full max-w-full min-w-0 overflow-hidden break-all">
      <!--<div :class="mapMode ? 'w-full max-w-full bg-blue-500 break-words overflow-hidden':'w-full'">-->
      <!-- Title -->
      <p
        class="font-bold whitespace-normal break-words"
        :class="
          mapDetailMode
            ? 'text-base line-clamp-2'
            : hasLongTitle
              ? 'text-base line-clamp-3'
              : 'text-lg'
        "
      >
        <NuxtLink
          v-if="detailsTo"
          :to="detailsTo"
          class="result-card-link focus-visible:outline-none focus-visible:underline"
        >
          {{ bookable.title }}
        </NuxtLink>
        <template v-else>{{ bookable.title }}</template>
      </p>
      <p>{{ getTenantName(bookable.tenantId) }}</p>

      <!-- Adresse und Entfernung -->
      <div class="w-full" :class="mapDetailMode ? '' : 'my-2 sm:my-5'">
        <AddressInformation
          :item="bookable"
          show-distance
          class="whitespace-normal break-before-auto"
          :class="mapDetailMode ? 'text-sm' : ''"
        />
      </div>
      <USeparator
        color="neutral"
        class="w-full"
        :ui="{ border: 'border-gray-200' }"
      />

      <!-- Eigenschaften -->
      <div
        v-if="!mapDetailMode"
        class="w-full my-2 sm:my-5 whitespace-normal break-words"
      >
        <BookableFlagDisplay v-if="bookable.flags" :flags="bookable.flags" />
      </div>
    </div>

    <!-- Preis -->
    <p
      v-if="availabilityUnchecked && !isNotSuitable"
      class="w-full text-xs text-right text-gray-500 dark:text-gray-400"
    >
      {{ $t("filter.availabilityUnchecked") }}
    </p>
    <div
      v-if="!isNotSuitable"
      class="w-full flex justify-end text-md font-bold"
    >
      <BookablePriceDisplay
        v-if="!isNotSuitable"
        :bookable="bookable"
        :calculated-price="calculatedPrice"
      />
    </div>
  </div>
</template>
<script setup>
import AddressInformation from "~/components/AddressInformation.vue";
import BookableFlagDisplay from "~/components/bookables/BookableFlagDisplay.vue";
import BookablePriceDisplay from "~/components/bookables/BookablePriceDisplay.vue";

const props = defineProps({
  bookable: {
    type: Object,
    required: true,
  },
  searchParams: {
    type: Object,
    default: null,
  },
  // Route of the detail page; the title links to it when set.
  detailsTo: {
    type: Object,
    default: null,
  },
  calculatedPrice: {
    type: Object,
    default: null,
  },
  isNotSuitable: {
    type: Boolean,
    default: false,
  },
  isNotBookable: {
    type: Boolean,
    default: false,
  },
  /** The period could not be checked: list price and a hint instead. */
  availabilityUnchecked: {
    type: Boolean,
    default: false,
  },
  entryPageMode: {
    type: Boolean,
    default: false,
  },
  mapDetailMode: {
    type: Boolean,
    default: false,
  },
});

const { getTenantName } = useTenant();

const hasLongTitle = computed(() => {
  return (props.bookable?.title?.length ?? 0) > 60;
});
</script>

<style scoped></style>
