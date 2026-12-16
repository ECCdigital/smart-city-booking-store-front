<script setup>
import { reachedPerBookingLimit } from "~/utils/amountLimits";
import { BOOKABLE_UNAVAILABLE } from "~/utils/checkoutErrors.js";
import { useCheckoutErrorMessage } from "~/composables/checkout/useCheckoutErrorMessage.js";
import { useFormatting } from "~/composables/utils/useFormatting.js";
import { useBreakpointCheck } from "~/composables/utils/useBreakpointCheck.js";
import CancellationRefundTierDisclosure from "~/components/CancellationRefundTierDisclosure.vue";

const props = defineProps({
  summary: {
    type: Object,
    default: null,
  },
  selectedTimePeriod: {
    type: Object,
    default: () => ({ start: null, end: null }),
  },
  needsTimePeriodSelection: {
    type: Boolean,
    default: false,
  },
  isActiveGroupBooking: {
    type: Boolean,
    default: false,
  },
  isValidating: {
    type: Boolean,
    default: false,
  },
  amounts: {
    type: Object,
    default: () => ({}),
  },
  maxAmounts: {
    type: Object,
    default: () => ({}),
  },
  /** Per-booking limit by id; tells it apart from capacity in `maxAmounts`. */
  maxAmountsPerBooking: {
    type: Object,
    default: () => ({}),
  },
  leadBookableId: {
    type: String,
    default: null,
  },
  mandatoryIds: {
    type: Array,
    default: () => [],
  },
  /** The least quantity by id, where another position holds it up. */
  minAmounts: {
    type: Object,
    default: () => ({}),
  },
  /**
   * By the id of a position whose amount follows others the titles of those;
   * its amount is shown, not chosen.
   */
  followedTitles: {
    type: Object,
    default: () => ({}),
  },
  /**
   * The positions of a series (`{ id, label }`), which share one line of the
   * summary: their quantities are chosen in rows of their own.
   */
  seriesPositions: {
    type: Array,
    default: () => [],
  },
  /** The tenant's refund scale, sorted; empty where nothing would be refunded. */
  cancellationRefundTiers: {
    type: Array,
    default: () => [],
  },
});

const emit = defineEmits(["update:amount"]);

// The card is sticky only where the checkout has two columns, from `lg` on
// (see the page).
const { isGreaterThanLg: isSticky } = useBreakpointCheck();

const { t } = useI18n();
const checkoutError = useCheckoutErrorMessage();

/** The message of a refused offer; an offer is unavailable without a code. */
const errorText = (err) =>
  checkoutError(err, { fallback: BOOKABLE_UNAVAILABLE }).text;
const formatting = useFormatting();

function formatEur(value) {
  if (value === null || value === undefined) return "–";
  return formatting.formatPrice(value);
}

function formatDate(dateStr) {
  if (!dateStr) return "";
  return formatting.formatDay(dateStr);
}

function formatTime(dateStr) {
  if (!dateStr) return "";
  return formatting.formatTime(dateStr);
}

const formattedTimePeriod = computed(() => {
  const { start, end } = props.selectedTimePeriod || {};
  if (!start || !end) return null;

  const startDate = new Date(start);
  const endDate = new Date(end);

  const sameDay = startDate.toDateString() === endDate.toDateString();

  if (sameDay) {
    return `${formatDate(start)}, ${formatTime(start)} – ${formatTime(end)}`;
  }

  return `${formatDate(start)}, ${formatTime(start)} – ${formatDate(end)}, ${formatTime(end)}`;
});

/** The least quantity of a position that stays in. */
function lowestAmount(id) {
  return props.minAmounts[id] ?? 1;
}

/** 0 takes a position out. */
function minAmount(id) {
  if (id === props.leadBookableId) return lowestAmount(id);
  if (props.mandatoryIds.includes(id)) return lowestAmount(id);
  return 0;
}

function maxAmount(id) {
  const raw = props.maxAmounts?.[id];
  if (raw == null) return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.trunc(n);
}

function clampAmount(id, amount) {
  const min = minAmount(id);
  let next = Number(amount);
  if (!Number.isFinite(next)) next = min;
  if (next > min) next = Math.max(next, lowestAmount(id));
  next = Math.max(next, min);
  const max = maxAmount(id);
  if (max != null) next = Math.min(next, max);
  return next;
}

function currentAmount(id) {
  return props.amounts[id] ?? minAmount(id);
}

function isAtMax(id) {
  const max = maxAmount(id);
  return max != null && currentAmount(id) >= max;
}

/** Shown at a position whose quantity follows others instead of a choice. */
function followsHint(id) {
  const items = props.followedTitles[id];
  return items ? t("checkout.quantityFollowsHint", { items }) : null;
}

/**
 * Where it follows others or min === max the quantity cannot be chosen:
 * show a static value.
 */
function isQuantityFixed(id) {
  if (followsHint(id)) return true;
  const max = maxAmount(id);
  return max != null && max <= minAmount(id);
}

function increment(id) {
  if (isAtMax(id)) return;
  emit("update:amount", {
    id,
    amount: clampAmount(id, currentAmount(id) + 1),
  });
}

function decrement(id) {
  const min = minAmount(id);
  const current = currentAmount(id);
  if (current > min) {
    const next = current > lowestAmount(id) ? current - 1 : min;
    emit("update:amount", { id, amount: clampAmount(id, next) });
  }
}

function handleDirectInput(id, event) {
  const val = parseInt(event.target.value, 10);
  const clamped = clampAmount(id, isNaN(val) ? minAmount(id) : val);
  event.target.value = clamped;
  emit("update:amount", { id, amount: clamped });
}

/** Shown at the stepper once the per-booking limit, not capacity, stops it. */
function perBookingHint(id) {
  const max = reachedPerBookingLimit(
    currentAmount(id),
    maxAmount(id),
    props.maxAmountsPerBooking?.[id],
  );
  if (max == null) return null;
  return t("checkout.maxAmountPerBookingHint", { max });
}

/** Why the quantity at a position stops or is not to choose. */
function quantityHint(id) {
  return followsHint(id) ?? perBookingHint(id);
}

function maxHint(id) {
  if (followsHint(id)) return followsHint(id);
  const max = maxAmount(id);
  if (max == null) return undefined;
  return perBookingHint(id) ?? t("checkout.maxAmountHint", { max });
}

const isSeries = computed(() => props.seriesPositions.length > 0);

/** The rows below the refusals, those of the quantities of a series first. */
const rows = computed(() => [
  ...props.seriesPositions.map((position) => ({
    ...position,
    key: `position-${position.id}`,
    hasQuantity: true,
    hasPrice: false,
  })),
  ...(props.summary?.items ?? []).map((item) => ({
    ...item,
    key: item.id,
    hasQuantity: !isSeries.value && !item.skipQuantity,
    hasPrice: true,
  })),
]);

function itemLabel(id) {
  const position = props.seriesPositions.find((item) => item.id === id);
  if (position) return position.label;
  const fromItems = props.summary?.items?.find((item) => item.id === id);
  if (fromItems?.label) return fromItems.label;
  const fromErrors = props.summary?.errors?.find((err) => err.id === id);
  return fromErrors?.label || "";
}

function quantityDecreaseLabel(id) {
  return t("checkout.quantityDecrease", { item: itemLabel(id) });
}

function quantityIncreaseLabel(id) {
  return t("checkout.quantityIncrease", { item: itemLabel(id) });
}

function quantityInputLabel(id) {
  return t("checkout.quantityInput", { item: itemLabel(id) });
}

function quantityFixedLabel(id) {
  return t("checkout.quantityFixed", {
    item: itemLabel(id),
    amount: currentAmount(id),
  });
}

/** Netto-Zeilenpreis oder Brutto-Gutscheinrabatt (priceDisplayEur) */
function displayPriceCell(item) {
  if (item.priceDisplayEur != null) return item.priceDisplayEur;
  if (item.amountEur != null) return item.amountEur;
  return null;
}

function displayOriginalPriceCell(item) {
  if (item.originalAmountEur != null) return item.originalAmountEur;
  return null;
}

function hasOriginalPriceCell(item) {
  const original = displayOriginalPriceCell(item);
  const current = displayPriceCell(item);
  return original != null && current != null && original > current;
}

function priceCellClass(item) {
  if (item.skipQuantity) return "text-emerald-600 dark:text-emerald-400";
  return null;
}

const hasContent = computed(() => {
  return (
    props.needsTimePeriodSelection ||
    (props.summary &&
      (props.summary.items.length > 0 || props.summary.errors.length > 0))
  );
});
</script>

<template>
  <Transition name="summary-bar">
    <div
      v-if="hasContent"
      class="relative rounded-xl border border-gray-200 dark:border-gray-700 bg-white/95 dark:bg-gray-900/95 backdrop-blur-md shadow-sm lg:shadow-2xl p-4 md:p-5 space-y-3"
    >
      <!-- Loading Overlay -->
      <div
        v-if="isValidating"
        class="absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-white/60 dark:bg-gray-900/60 backdrop-blur-sm"
      >
        <UIcon
          name="i-lucide-loader-2"
          size="24"
          class="text-primary animate-spin"
        />
      </div>

      <div
        v-if="formattedTimePeriod"
        class="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300"
      >
        <UIcon
          name="i-lucide-calendar"
          size="16"
          class="text-primary shrink-0"
        />
        <span>{{ formattedTimePeriod }}</span>
      </div>

      <div
        v-if="isActiveGroupBooking && needsTimePeriodSelection"
        class="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300"
      >
        <UIcon name="i-lucide-list-x" size="16" class="shrink-0" />
        <span>{{ $t("checkout.generateGroupBooking") }}</span>
      </div>
      <div
        v-else-if="needsTimePeriodSelection"
        class="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300"
      >
        <UIcon name="i-lucide-calendar-clock" size="16" class="shrink-0" />
        <span>{{ $t("checkout.selectTimePeriodTitle") }}</span>
      </div>

      <template v-else-if="summary">
        <div
          v-for="err in summary.errors"
          :key="`err-${err.id}`"
          class="flex items-center gap-3 p-2.5 rounded-lg bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800"
        >
          <UIcon
            name="i-lucide-alert-circle"
            class="text-red-600 dark:text-red-400 shrink-0"
            size="16"
          />

          <div class="flex-1 min-w-0">
            <span
              :title="err.label"
              class="block text-sm font-medium text-red-800 dark:text-red-200 truncate"
            >
              {{ err.label }}
            </span>
            <span class="block text-xs text-red-700 dark:text-red-400 mt-0.5">
              {{ errorText(err) }}
            </span>
          </div>

          <!-- The refusal of a date: its quantities are in their own rows. -->
          <div
            v-if="!isSeries && isQuantityFixed(err.id)"
            class="tabular-nums text-sm font-medium text-red-800 dark:text-red-200 flex-shrink-0 w-[5.25rem] text-center"
            :title="maxHint(err.id)"
            :aria-label="quantityFixedLabel(err.id)"
          >
            {{ currentAmount(err.id) }}
          </div>
          <div
            v-else-if="!isSeries"
            class="flex items-center gap-0.5 flex-shrink-0"
          >
            <button
              type="button"
              class="w-5 h-5 flex items-center justify-center rounded text-red-400 dark:text-red-500 hover:text-red-600 dark:hover:text-red-300 transition-colors disabled:opacity-25 disabled:cursor-not-allowed"
              :disabled="currentAmount(err.id) <= minAmount(err.id)"
              :aria-label="quantityDecreaseLabel(err.id)"
              @click="decrement(err.id)"
            >
              <UIcon name="i-lucide-minus" size="12" />
            </button>
            <input
              type="number"
              :value="currentAmount(err.id)"
              :min="minAmount(err.id)"
              :max="maxAmount(err.id) ?? undefined"
              :aria-label="quantityInputLabel(err.id)"
              class="amount-input w-8 h-6 text-center tabular-nums text-sm font-medium text-red-800 dark:text-red-200 bg-transparent border-b border-red-300 dark:border-red-700 focus:border-red-500 focus:outline-none"
              @change="handleDirectInput(err.id, $event)"
            />
            <button
              type="button"
              class="w-5 h-5 flex items-center justify-center rounded text-red-400 dark:text-red-500 hover:text-red-600 dark:hover:text-red-300 transition-colors disabled:opacity-25 disabled:cursor-not-allowed"
              :disabled="isAtMax(err.id)"
              :title="isAtMax(err.id) ? maxHint(err.id) : undefined"
              :aria-label="quantityIncreaseLabel(err.id)"
              @click="increment(err.id)"
            >
              <UIcon name="i-lucide-plus" size="12" />
            </button>
          </div>
        </div>

        <p
          v-if="isSeries"
          class="text-xs font-medium text-gray-500 dark:text-gray-400"
        >
          {{ $t("groupBooking.summary.quantityPerDate") }}
        </p>
        <div
          v-for="item in rows"
          :key="item.key"
          class="flex items-center gap-3 text-sm md:text-base text-gray-700 dark:text-gray-200"
        >
          <div class="flex-1 min-w-0">
            <span :title="item.label" class="line-clamp-2">{{
              item.label
            }}</span>
            <span
              v-if="item.hasQuantity && quantityHint(item.id)"
              class="block text-xs text-gray-500 dark:text-gray-400 mt-0.5"
            >
              {{ quantityHint(item.id) }}
            </span>
          </div>

          <div
            v-if="item.hasQuantity && isQuantityFixed(item.id)"
            class="tabular-nums text-sm font-medium text-gray-900 dark:text-white flex-shrink-0 w-[5.25rem] text-center"
            :title="maxHint(item.id)"
            :aria-label="quantityFixedLabel(item.id)"
          >
            {{ currentAmount(item.id) }}
          </div>
          <div
            v-else-if="item.hasQuantity"
            class="flex items-center gap-0.5 flex-shrink-0"
          >
            <button
              type="button"
              class="w-5 h-5 flex items-center justify-center rounded text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300 transition-colors disabled:opacity-25 disabled:cursor-not-allowed"
              :disabled="currentAmount(item.id) <= minAmount(item.id)"
              :aria-label="quantityDecreaseLabel(item.id)"
              @click="decrement(item.id)"
            >
              <UIcon name="i-lucide-minus" size="12" />
            </button>
            <input
              type="number"
              :value="currentAmount(item.id)"
              :min="minAmount(item.id)"
              :max="maxAmount(item.id) ?? undefined"
              :aria-label="quantityInputLabel(item.id)"
              class="amount-input w-8 h-6 text-center tabular-nums text-sm font-medium text-gray-900 dark:text-white bg-transparent border-b border-gray-200 dark:border-gray-700 focus:border-primary focus:outline-none"
              @change="handleDirectInput(item.id, $event)"
            />
            <button
              type="button"
              class="w-5 h-5 flex items-center justify-center rounded text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300 transition-colors disabled:opacity-25 disabled:cursor-not-allowed"
              :disabled="isAtMax(item.id)"
              :title="isAtMax(item.id) ? maxHint(item.id) : undefined"
              :aria-label="quantityIncreaseLabel(item.id)"
              @click="increment(item.id)"
            >
              <UIcon name="i-lucide-plus" size="12" />
            </button>
          </div>
          <div v-else class="w-[5.25rem] flex-shrink-0" aria-hidden="true" />

          <!-- Preis -->
          <div
            v-if="item.hasPrice && displayPriceCell(item) != null"
            class="tabular-nums whitespace-nowrap text-right min-w-[80px]"
          >
            <span
              v-if="hasOriginalPriceCell(item)"
              class="block text-xs text-gray-400 line-through"
            >
              {{ formatEur(displayOriginalPriceCell(item)) }}
            </span>
            <span :class="priceCellClass(item)">
              {{ formatEur(displayPriceCell(item)) }}
            </span>
          </div>
          <span
            v-else-if="item.hasPrice"
            class="text-gray-400 text-right min-w-[80px]"
          >–</span>
        </div>

        <!-- MwSt. -->
        <div
          v-if="summary.taxAmount > 0"
          class="flex items-center justify-between text-sm text-gray-500 dark:text-gray-400"
        >
          <span>{{ $t("price.vat") }}</span>
          <span class="tabular-nums whitespace-nowrap">
            {{ formatEur(summary.taxAmount) }}
          </span>
        </div>

        <div
          class="border-t border-gray-200 dark:border-gray-700 pt-3 flex items-center justify-between"
        >
          <span
            class="text-base md:text-lg font-bold text-gray-900 dark:text-white"
          >
            {{ $t("price.total") }}
          </span>
          <span
            v-if="summary.total > 0"
            class="text-base md:text-lg font-bold tabular-nums whitespace-nowrap text-primary"
          >
            {{ formatEur(summary.total) }}
          </span>
          <span v-else class="text-gray-400">{{ $t("price.free") }}</span>
        </div>

        <CancellationRefundTierDisclosure
          class="border-t border-gray-200 dark:border-gray-700 pt-3"
          :tiers="cancellationRefundTiers"
          :scrollable="isSticky"
          compact
        />
      </template>
    </div>
  </Transition>
</template>

<style scoped>
.summary-bar-enter-active,
.summary-bar-leave-active {
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

.summary-bar-enter-from,
.summary-bar-leave-to {
  opacity: 0;
  transform: translateY(20px);
}

.amount-input::-webkit-outer-spin-button,
.amount-input::-webkit-inner-spin-button {
  -webkit-appearance: none;
  margin: 0;
}

.amount-input {
  -moz-appearance: textfield;
}
</style>
