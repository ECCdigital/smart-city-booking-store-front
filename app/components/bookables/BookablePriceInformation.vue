<template>
  <div>
    <!-- Above the threshold the list scrolls within a fixed height; it then
         takes keyboard focus and a name, so it can be scrolled without a
         mouse (WCAG 2.1.1) and screen readers announce it. -->
    <div
      :class="isScrollable ? SCROLL_AREA_CLASSES : undefined"
      :role="isScrollable ? 'region' : undefined"
      :tabindex="isScrollable ? 0 : undefined"
      :aria-label="isScrollable ? t('price.listScrollable') : undefined"
    >
      <div
        v-for="(priceCategory, i) in relevantPriceCategories"
        :key="i"
        class="flex content-center w-full"
        :class="compact ? 'px-3 py-1' : 'p-3'"
      >
        <!-- External category -->
        <template v-if="isExternalCategory(priceCategory)">
          <div class="basis-2/5 content-center text-right">
            {{ getExternalUnitLabel(priceCategory.unit) }}
          </div>
          <div class="basis-1/5" />
          <div class="basis-2/5 content-center">
            <span class="font-bold">
              {{ getGrossPrice(priceCategory.priceEur) }}
            </span>
          </div>
        </template>

        <!-- Internal category -->
        <template v-else>
          <div v-if="hasPriceConditions(priceCategory)" class="basis-2/5">
            <div
              v-if="priceCategory.interval.end || priceCategory.interval.start"
              class="content-center text-right"
            >
              {{
                getInterval(
                  priceCategory.interval.start,
                  priceCategory.interval.end,
                  item.priceType,
                )
              }}
            </div>
            <div
              v-else-if="priceCategory.weekdays.length > 0"
              class="text-right"
            >
              <p v-for="(day, idx) in priceCategory.weekdays" :key="idx">
                {{ getWeekdayName(day) }}
              </p>
            </div>
            <!-- Beside the conditions, not instead of them: a flat rate is the
                 price of the whole booking also on some weekdays or for an
                 interval (ECCdigital/tickets#1619). -->
            <div
              v-if="isFlatRate(item, priceCategory)"
              class="flex justify-end"
            >
              <UTooltip :text="fixedPriceHint">
                <UBadge
                  class="ml-2"
                  color="secondary"
                  variant="outline"
                  :ui="FLAT_RATE_UI"
                >
                  {{ $t("price.flatRate") }}
                </UBadge>
              </UTooltip>
            </div>
          </div>

          <div v-if="hasPriceConditions(priceCategory)" class="basis-1/5" />

          <div
            class="content-center"
            :class="
              hasPriceConditions(priceCategory)
                ? 'basis-2/5 '
                : 'text-center w-full'
            "
          >
            <span class="font-bold">
              {{ getGrossPrice(priceCategory.priceEur) }}
            </span>
            <span v-if="!isFlatRate(item, priceCategory)">
              / {{ getUnit() }}
            </span>
          </div>
        </template>
      </div>
    </div>

    <UAlert
      v-if="startedHoursHint"
      :title="startedHoursHint"
      icon="i-lucide-info"
      variant="ghost"
      class="p-1 text-info w-full my-2 text-sm flex items-center justify-center"
      :ui="{ wrapper: 'flex-initial' }"
      data-test="started-hours-hint"
    />
    <div v-if="holidayHint" class="text-center italic w-full">
      {{ holidayHint }}
    </div>
    <div v-if="forFreeHint" class="text-center w-full">
      {{ forFreeHint }}
    </div>
  </div>
</template>

<script setup>
import { useFormatting } from "~/composables/utils/useFormatting.js";
import { FOCUS_OUTLINE } from "~/utils/focusClasses.js";
import {
  countsStartedDays,
  countsStartedHours,
  isFlatRate,
} from "~/utils/startedHours.js";

// From this many entries the compact list is limited in height and scrolls.
const SCROLL_THRESHOLD = 8;
// Room for seven and a half compact entries: the cut-off entry at the
// bottom shows that there is more, also where the scrollbar is hidden.
const SCROLL_AREA_CLASSES = `price-scroll-area max-h-60 overflow-y-auto rounded-sm ${FOCUS_OUTLINE}`;

// Filled with the accent, or with secondary without one, its text in that
// colour's contrast.
const FLAT_RATE_UI = {
  base: "bg-[color:var(--ui-accent,var(--ui-secondary))] text-[color:var(--ui-accent-contrast,var(--ui-secondary-contrast))] ring-[color:var(--ui-accent,var(--ui-secondary))]",
};

const { t } = useI18n();

const { weekdayNames, formatPrice } = useFormatting();

const props = defineProps({
  item: {
    type: Object,
    required: true,
  },
  isEventWithMultipleCategories: {
    type: Boolean,
    default: false,
  },
  // Tighter entries, and a scrolling list from `SCROLL_THRESHOLD` entries on.
  // Set for bookables only; events keep the roomy list.
  compact: {
    type: Boolean,
    default: false,
  },
});

function isExternalCategory(category) {
  return category.external === true;
}

const relevantPriceCategories = computed(() => {
  if (forFreeHint.value || !props.item.priceCategories) {
    return [];
  }
  return props.item.priceCategories.filter(
    (category) =>
      isExternalCategory(category) || category.holidays.length === 0,
  );
});

const isScrollable = computed(
  () =>
    props.compact && relevantPriceCategories.value.length >= SCROLL_THRESHOLD,
);

const forFreeHint = computed(() => {
  if (!props.item.priceCategories) return "";
  const internal = props.item.priceCategories.filter(
    (c) => !isExternalCategory(c),
  );
  if (
    internal.length === 1 &&
    (internal[0].priceEur === 0 || !internal[0].priceEur)
  ) {
    return t("price.itemIsFree");
  }
  return "";
});

const fixedPriceHint = computed(() => {
  const unit =
    props.item.priceType === "per-hour" || props.item.priceType === "per-day"
      ? t("price.duration")
      : t("price.quantity");
  return t("price.independentOf", { unit });
});

const startedHoursHint = computed(() => {
  if (forFreeHint.value) return "";
  if (countsStartedHours(props.item)) return t("price.startedHoursHint");
  if (countsStartedDays(props.item)) return t("price.startedDaysHint");
  return "";
});

const holidayHint = computed(() => {
  if (!props.item.priceCategories) return "";
  if (
    props.item.priceCategories.some(
      (category) =>
        !isExternalCategory(category) && category.holidays.length > 0,
    )
  ) {
    return t("price.holidayHint");
  }
  return "";
});

function hasPriceConditions(priceCategory) {
  if (props.isEventWithMultipleCategories) {
    return true;
  } else if (
    priceCategory.weekdays.length > 0 ||
    priceCategory.interval.start ||
    priceCategory.interval.end ||
    isFlatRate(props.item, priceCategory)
  ) {
    return true;
  }
  return false;
}

function getGrossPrice(price) {
  if (props.item.priceValueAddedTax) {
    const gross = price + (price * props.item.priceValueAddedTax) / 100;
    return formatPrice(gross);
  }
  return formatPrice(price);
}

function getUnit() {
  const type = props.item.priceType;
  if (type === "per-hour") {
    return t("price.unitHour");
  } else if (type === "per-day") {
    return t("price.unitDay");
  } else if (type === "per-square-meter") return "m²";
  else {
    return t("price.unitItem");
  }
}

function getExternalUnitLabel(unit) {
  const labels = {
    hour: t("price.perHourCap"),
    day: t("price.perDayCap"),
    week: t("price.perWeekCap"),
    month: t("price.perMonthCap"),
    year: t("price.perYearCap"),
    "service-fee": t("price.serviceFee"),
  };
  return labels[unit] || unit;
}

function getInterval(start, end, priceType) {
  const suffix = getUnit(priceType);
  let interval = "";
  if (!start) {
    interval = t("price.intervalTo", { value: end });
  }
  if (!end) {
    interval = t("price.intervalFrom", { value: start });
  }
  if (start && end) {
    interval = `${start} - ${end}`;
  }
  return `${interval} ${suffix}`;
}

function getWeekdayName(dayNumber) {
  // From `Intl`, indexed the way `Date.prototype.getDay()` counts.
  return weekdayNames("long")[dayNumber];
}
</script>

<style scoped>
/* A scrollbar that stays visible in Chromium and WebKit, where it would
   otherwise only show while scrolling, with its thumb at 3:1 or more against
   the grey box (WCAG 1.4.11). Chromium ignores these pseudo-elements once
   `scrollbar-color` is set, so that is only given to Firefox. */
.price-scroll-area::-webkit-scrollbar {
  width: 8px;
}
.price-scroll-area::-webkit-scrollbar-thumb {
  background-color: var(--color-gray-500, #6b7280);
  border-radius: 4px;
}
.dark .price-scroll-area::-webkit-scrollbar-thumb {
  background-color: var(--color-gray-400, #9ca3af);
}
@supports not selector(::-webkit-scrollbar) {
  .price-scroll-area {
    scrollbar-width: thin;
    scrollbar-color: var(--color-gray-500, #6b7280) transparent;
  }
  .dark .price-scroll-area {
    scrollbar-color: var(--color-gray-400, #9ca3af) transparent;
  }
}
</style>
