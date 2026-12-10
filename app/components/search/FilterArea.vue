<template>
  <!--
    As a dialog, header and actions stay put and only the filters scroll:
    the column fills the modal, whose height is capped to the viewport.
  -->
  <div
    :class="
      useAsDialog
        ? 'flex flex-col flex-1 min-h-0'
        : 'my-2 p-2 border border-gray-200 rounded'
    "
  >
    <div
      class="flex justify-between items-center"
      :class="useAsDialog ? 'shrink-0 px-4 sm:px-6' : ''"
    >
      <p class="my-4 font-bold">{{ $t("filter.title") }}</p>
      <UTooltip v-if="!useAsDialog" :text="$t('filter.reset')">
        <UButton
          v-if="!useAsDialog && isFilterActive"
          icon="i-lucide-trash"
          color="primary"
          variant="ghost"
          class="rounded-full py-2 px-3"
          :aria-label="$t('filter.reset')"
          @click="removeFilter"
        />
      </UTooltip>
      <UTooltip v-else :text="$t('meta.pages.close')">
        <UButton
          color="neutral"
          variant="ghost"
          icon="i-lucide-x"
          class="rounded-xl"
          :aria-label="$t('meta.pages.close')"
          @click="() => emit('close')"
        />
      </UTooltip>
    </div>
    <USeparator v-if="!useAsDialog" class="border-gray-200" />
    <div
      :class="
        useAsDialog
          ? 'flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6 border-y border-default'
          : ''
      "
    >
      <div class="my-4 space-y-3">
        <div class="space-y-3">
          <USwitch
            v-model="_includeNonSuitable"
            color="secondary"
            :label="$t('filter.includeNonSuitable')"
            @change="instantFilter"
          />
        </div>
      </div>

      <!-- Typ -->
      <div class="my-7">
        <FilterCheckboxGroup
          v-model="_categories"
          :legend="$t('filter.category')"
          :items="possibleCategories"
          @change="instantFilter"
        />
      </div>

      <!-- Events -->
      <div v-if="hasEvents" class="my-7 space-y-3">
        <p class="mb-3">{{ $t("filter.eventsSection") }}</p>
        <USwitch
          v-model="_onlyPublicEvents"
          color="secondary"
          :label="$t('filter.onlyPublicEvents')"
          @change="instantFilter"
        />
        <USwitch
          v-model="_onlyRegistrationNeededEvents"
          color="secondary"
          :label="$t('filter.onlyRegistrationNeeded')"
          @change="instantFilter"
        />
      </div>

      <!--
        Anbieter. Inside a tenant the search only holds that tenant's offers;
        the tenant shows as the one checked provider, and unchecking it leaves
        the tenant for the search over every provider. The hint says so before
        it happens, as a change of context must be announced (WCAG 3.2.2).
      -->
      <div v-if="contextTenant" class="my-7">
        <p class="mb-3">{{ $t("filter.provider") }}</p>
        <UCheckbox
          v-model="_inTenant"
          color="secondary"
          :aria-describedby="leaveTenantHintId"
          :ui="{ label: 'text-base' }"
          @update:model-value="onContextTenantChange"
        >
          <template #label>
            <span class="flex">
              {{ contextTenant.label }}
              <span class="text-gray-500 ml-2 text-sm content-center"
                >({{ contextTenant.count }})</span
              >
            </span>
          </template>
        </UCheckbox>
        <p :id="leaveTenantHintId" class="mt-1 ms-6 text-sm text-muted">
          {{ $t("filter.leaveTenantHint") }}
        </p>
      </div>
      <div v-else-if="possibleTenants.length > 1" class="my-7">
        <FilterCheckboxGroup
          v-model="_tenants"
          :legend="$t('filter.provider')"
          :items="possibleTenants"
          use-more-button
          @change="instantFilter"
        />
      </div>

      <!-- Orte -->
      <div v-if="possibleCities && possibleCities.length" class="my-7">
        <FilterCheckboxGroup
          v-model="_cities"
          :legend="$t('filter.cities')"
          :items="possibleCities"
          use-more-button
          @change="instantFilter"
        />
      </div>

      <!-- Distanz -->
      <div v-if="distance != null" class="my-7">
        <p class="mb-3">{{ $t("filter.distance") }}</p>
        <p class="mb-3">0 km - {{ _distance }} km</p>
        <FilterHistogramSlider
          v-model="_distance"
          mode="single"
          :min="0"
          :max="distanceRange[1]"
          :step="dynamicDistanceStep"
          :values="distanceValues"
          @change="instantFilter"
        />
      </div>

      <!-- Price-->
      <div class="my-7">
        <p class="mb-3">{{ $t("filter.price") }}</p>
        <p class="mb-3">
          {{ formatPrice(_price[0]) }} - {{ formatPrice(_price[1]) }}
        </p>

        <FilterHistogramSlider
          v-model="_price"
          mode="range"
          :min="dynamicMinPrice"
          :max="dynamicMaxPrice"
          :step="dynamicPriceStep"
          :values="priceValues"
          @change="instantFilter"
        />
      </div>

      <!-- Custom Field Filter -->
      <div v-if="sortedCustomFieldFilters.length > 0" class="my-7">
        <p class="mb-1">{{ $t("filter.more") }}</p>
        <p v-if="hasEvents" class="mb-3 text-sm text-gray-500">
          {{ $t("filter.customFieldsBookablesOnly") }}
        </p>
        <div class="space-y-4">
          <CustomFieldFilter
            v-for="cf in sortedCustomFieldFilters"
            :key="cf.definition.id"
            v-model="_customFieldValues[cf.definition.id]"
            :definition="cf.definition"
            :filter-type="cf.filterType"
            :meta="cf.meta"
            @change="onCustomFieldChange"
          />
        </div>
      </div>
    </div>

    <div
      v-if="useAsDialog"
      class="shrink-0 flex flex-wrap justify-between gap-2 px-4 sm:px-6 py-3"
    >
      <UButton
        v-if="isFilterActive"
        :label="$t('filter.remove')"
        icon="i-lucide-trash"
        color="primary"
        variant="soft"
        class="rounded-lg py-2 px-3"
        @click="removeFilter"
      />
      <div v-else class="flex-1" />
      <UButton
        :label="$t('filter.apply')"
        icon="i-lucide-funnel"
        color="primary"
        variant="soft"
        class="rounded-lg py-2 px-3"
        @click="onFilter"
      />
    </div>
  </div>
</template>
<script setup>
import { useCatalogQueryState } from "~/composables/search/useCatalogQueryState";
import { useCustomFieldFilters } from "~/composables/search/useCustomFieldFilters";
import {
  applyCatalogFilters,
  MatchStatus,
} from "~/composables/search/catalogFilters";
import { computeSliderStep } from "~/utils/sliderStep";
import CustomFieldFilter from "~/components/search/CustomFieldFilter.vue";
import FilterHistogramSlider from "~/components/search/FilterHistogramSlider.vue";
import FilterCheckboxGroup from "~/components/search/FilterCheckboxGroup.vue";
import { useTenantStore } from "~~/stores/tenant.js";
import {
  OFFER_KINDS,
  fromPriceOf,
  isEventItem,
} from "~/composables/search/offer";
import { useFormatting } from "~/composables/utils/useFormatting.js";

const { t } = useI18n();
const { formatPrice } = useFormatting();

const searchIsInitialized = defineModel("isInitailized", { type: Boolean });
const props = defineProps({
  bookables: {
    type: Array,
    required: true,
  },
  useAsDialog: {
    type: Boolean,
    default: false,
  },
  includeNonSuitable: {
    type: Boolean,
    default: false,
  },
  categories: {
    type: Array,
    default: () => [],
  },
  cities: {
    type: Array,
    default: () => [],
  },
  tenants: {
    type: Array,
    default: () => [],
  },
  distance: {
    type: Number,
    default: null,
  },
  price: {
    type: Array,
    default: () => [],
  },
  onlyPublicEvents: {
    type: Boolean,
    default: false,
  },
  onlyRegistrationNeededEvents: {
    type: Boolean,
    default: false,
  },
  customFields: {
    type: Object,
    default: () => ({}),
  },
});
const emit = defineEmits(["filter", "close"]);

// Results the search itself kept. Options and slider bounds derive from this
const searchResults = computed(() =>
  props.bookables.filter((b) => b.matchStatus !== MatchStatus.NO_MATCH),
);

//Filter Variables
const { isFilterActive } = useCatalogQueryState();
const _includeNonSuitable = ref(props.includeNonSuitable);
const _cities = ref(props.cities);
const _onlyPublicEvents = ref(props.onlyPublicEvents);
const _onlyRegistrationNeededEvents = ref(props.onlyRegistrationNeededEvents);
const _categories = ref(props.categories);
const _tenants = ref(props.tenants);

const hasEvents = computed(() =>
  props.bookables.some((b) => isEventItem(b.item)),
);

// The Kind facet: every Kind, in a fixed order, none hidden at zero — a Kind
// that vanishes on a search with no match reads as a bug.
//toDo - read the bookable types from the instance later
const KIND_LABEL_KEYS = {
  room: "room",
  "event-location": "eventLocation",
  resource: "resource",
  ticket: "ticket",
  event: "event",
};
const possibleCategories = computed(() => {
  const counts = {};
  for (const b of facetMatches("cat")) {
    const kind = b.item?.type;
    if (!kind) continue;
    counts[kind] = (counts[kind] || 0) + 1;
  }

  return OFFER_KINDS.map((kind) => ({
    label: t(`filter.categories.${KIND_LABEL_KEYS[kind]}`),
    value: kind,
    count: counts[kind] || 0,
  }));
});

// Anbieter: the tenants the results come from, named from the tenant store.
// A tenant the store has not loaded falls back to its id rather than dropping
// out of the list. The list comes from every result the search kept; the
// count comes from the other filters' results, and the order follows that
// count, so providers with hits are not hidden behind "Show all". Ties go
// to the total count, then to the name.
const tenantStore = useTenantStore();

function countTenants(wrappers) {
  const tenantCount = {};
  for (const b of wrappers) {
    const tenantId = b.item?.tenantId;
    if (tenantId) {
      tenantCount[tenantId] = (tenantCount[tenantId] || 0) + 1;
    }
  }
  return tenantCount;
}

const possibleTenants = computed(() => {
  if (!props.bookables || props.bookables.length === 0) {
    return [];
  }

  const allCounts = countTenants(searchResults.value);
  const facetCounts = countTenants(facetMatches("tenants"));

  const tenantName = (id) => tenantStore.getTenantById(id)?.name ?? id;

  return Object.entries(allCounts)
    .map(([value, total]) => ({
      label: tenantName(value),
      value,
      count: facetCounts[value] || 0,
      total,
    }))
    .sort(
      (a, b) =>
        b.count - a.count ||
        b.total - a.total ||
        a.label.localeCompare(b.label),
    )
    .map(({ total: _total, ...item }) => item);
});

// The tenant the search runs in, if any.
const { tenantID, leaveTenant } = useTenantRoute();
// The sidebar and the dialog can both be in the page: one id each.
const leaveTenantHintId = useId();
const _inTenant = ref(true);

const contextTenant = computed(() => {
  if (!tenantID.value) return null;
  return {
    label: tenantStore.getTenantById(tenantID.value)?.name ?? tenantID.value,
    count: countTenants(facetMatches("tenants"))[tenantID.value] || 0,
  };
});

// Leaving the tenant is a new search, not a pending filter: it happens at
// once, in the dialog as well, and keeps the applied query.
function onContextTenantChange(checked) {
  if (checked) return;
  emit("close");
  return leaveTenant();
}

//Distanz
const _distance = ref(props.distance ?? 100);
watch(
  () => props.distance,
  (newVal) => {
    _distance.value = newVal;
  },
);

const distanceRange = computed(() => {
  if (!props.bookables || props.bookables.length === 0) {
    return props.distance != null ? [0, props.distance] : [0, 100];
  }

  const distances = props.bookables
    .filter(
      (b) =>
        b.matchStatus !== MatchStatus.NO_MATCH && b.item.distanceMeter != null,
    )
    .map((b) => b.item.distanceMeter);

  if (distances.length === 0) {
    return props.distance != null ? [0, props.distance] : [0, 100];
  }

  const maxDistanceKm = Math.max(...distances) / 1000;

  if (maxDistanceKm > props.distance) {
    return [0, Math.ceil(maxDistanceKm / 5) * 5];
  } else {
    return [0, props.distance];
  }
});

const dynamicDistanceStep = computed(() =>
  computeSliderStep(0, distanceRange.value[1], { minStep: 5 }),
);

//Price
const priceValues = computed(() => {
  return facetMatches("price")
    .map((b) => getMinPrice(b))
    .filter((p) => p != null && !isNaN(p));
});

const possiblePriceRange = computed(() => {
  if (!props.bookables || props.bookables.length === 0) {
    return [0, 100];
  }

  const validPrices = searchResults.value
    .map((b) => getMinPrice(b))
    .filter((price) => price !== undefined && price !== null && !isNaN(price));

  //set endpoints rounded to 5
  const minPrice =
    validPrices.length > 0 ? Math.floor(Math.min(...validPrices) / 5) * 5 : 0;
  const maxPrice =
    validPrices.length > 0 ? Math.ceil(Math.max(...validPrices) / 5) * 5 : 100;

  return [minPrice, maxPrice];
});

const dynamicPriceStep = computed(() =>
  computeSliderStep(possiblePriceRange.value[0], possiblePriceRange.value[1], {
    minStep: 5,
  }),
);
const dynamicMaxPrice = computed(() => {
  if (possiblePriceRange.value[1] === 0) {
    return 0;
  }
  const remainder = possiblePriceRange.value[1] % dynamicPriceStep.value;
  if (remainder === 0) {
    return possiblePriceRange.value[1];
  } else {
    return possiblePriceRange.value[1] + (dynamicPriceStep.value - remainder);
  }
});
const dynamicMinPrice = computed(() => {
  if (possiblePriceRange.value[0] === dynamicMaxPrice.value) {
    return 0;
  }
  return possiblePriceRange.value[0];
});

const _price = ref(
  props.price?.length === 2
    ? props.price
    : [dynamicMinPrice.value, dynamicMaxPrice.value],
);
// When the bounds move (a new search changes the prices), an untouched
// selection follows them and a narrowed one is clamped into them, so the
// user's price choice survives a search while other filters keep counting.
watch([dynamicMinPrice, dynamicMaxPrice], ([min, max], [oldMin, oldMax]) => {
  const [lo, hi] = _price.value;
  if (lo === oldMin && hi === oldMax) {
    _price.value = [min, max];
    return;
  }
  const nextLo = Math.min(Math.max(lo, min), max);
  const nextHi = Math.max(Math.min(hi, max), min);
  if (nextLo !== lo || nextHi !== hi) {
    _price.value = [nextLo, nextHi];
  }
});

// The price an Offer enters the histogram with: the calculated one once a
// period has been searched, otherwise its "from" price, whatever its Kind.
function getMinPrice(wrapper) {
  if (wrapper.matchStatus === MatchStatus.NO_MATCH) {
    return null;
  }
  if (searchIsInitialized.value && wrapper.calculatedPrice) {
    return wrapper.calculatedPrice.userGrossPriceEur;
  }
  return fromPriceOf(wrapper.item);
}

//Locations
const distanceValues = computed(() => {
  return facetBase("distance")
    .filter(
      (b) =>
        b.matchStatus !== MatchStatus.NO_MATCH && b.item.distanceMeter != null,
    )
    .map((b) => b.item.distanceMeter / 1000);
});

function countCities(wrappers) {
  const cityCount = {};
  for (const b of wrappers) {
    const city = extractCity(b.item.location);
    if (city) {
      cityCount[city] = (cityCount[city] || 0) + 1;
    }
  }
  return cityCount;
}

// The list and its order come from every result the search kept; the count
// per city comes from the results the other filters leave over.
const possibleCities = computed(() => {
  if (!props.bookables || props.bookables.length === 0) {
    return [];
  }

  const allCounts = countCities(searchResults.value);
  const facetCounts = countCities(facetMatches("cities"));

  return Object.entries(allCounts)
    .sort(([a, ac], [b, bc]) => bc - ac || a.localeCompare(b))
    .map(([city]) => ({
      label: city,
      value: city.toLowerCase(),
      count: facetCounts[city] || 0,
    }));
});

function extractCity(location) {
  if (location && typeof location === "string") {
    return extractCityFromString(location);
  } else if (location && typeof location === "object") {
    if (location.address && location.address.city) {
      return location.address.city;
    } else if (location.display_address) {
      return extractCityFromString(location.display_address);
    }
  }
  return "";
}
function extractCityFromString(location) {
  if (!location) {
    return "";
  }
  const trimmed = location.trim();

  //1.) if no digits are present -> probably just the city (split and take last part)
  if (!/\d/.test(trimmed)) {
    const parts = trimmed.split(/\s+/);
    return parts[parts.length - 1];
  }

  //2.) Split by commas anc check for "PLZ Ort" pattern
  const commaParts = trimmed
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);

  for (const part of commaParts) {
    const match = part.match(/(\d{4,5})\s+(.+)/);
    if (match) {
      return match[2].trim();
    }
  }

  //3.) if nothing found, use last part and keep only words with letters
  const last = commaParts[commaParts.length - 1] || trimmed;
  const words = last.split(/\s+/).filter((w) => /[A-Za-zÄÖÜäöüß]/.test(w));
  return words.join(" ");
}

// Facet counts: each filter counts against the results every *other* filter
// leaves over. The local values are used so the dialog reflects a pending
//  selection before it is applied.
const priceCriteria = computed(() => {
  const sameAsPossible =
    _price.value?.length === 2 &&
    _price.value[0] === possiblePriceRange.value[0] &&
    _price.value[1] === possiblePriceRange.value[1];
  return sameAsPossible ? [] : _price.value;
});

const localCriteria = computed(() => ({
  inclNoSuitable: _includeNonSuitable.value,
  pubEv: _onlyPublicEvents.value,
  regEv: _onlyRegistrationNeededEvents.value,
  cat: _categories.value,
  cities: _cities.value,
  tenants: _tenants.value,
  distance: _distance.value,
  hasLocation: props.distance != null,
  price: priceCriteria.value,
  customFields: _customFieldValues.value,
}));

function facetBase(skip) {
  return applyCatalogFilters(props.bookables, localCriteria.value, {
    getMinPrice,
    skip,
  });
}

function facetMatches(skip) {
  return facetBase(skip).filter((b) => b.matchStatus === MatchStatus.MATCH);
}

function instantFilter() {
  if (!props.useAsDialog) {
    onFilter();
  }
}
function onFilter() {
  const filter = {};

  if (!Array.isArray(_price.value) || _price.value.length !== 2) {
    _price.value = possiblePriceRange.value.slice();
  }

  filter.inclNoSuitable = _includeNonSuitable.value;
  filter.pubEv = _onlyPublicEvents.value;
  filter.regEv = _onlyRegistrationNeededEvents.value;
  filter.cat = _categories.value;
  filter.cities = _cities.value;
  filter.tenants = _tenants.value;
  filter.distance = _distance.value;
  filter.price = priceCriteria.value;
  filter.customFields = _customFieldValues.value;

  emit("filter", filter);
}

function removeFilter() {
  _includeNonSuitable.value = false;
  _onlyPublicEvents.value = false;
  _onlyRegistrationNeededEvents.value = false;
  _cities.value = [];
  _categories.value = [];
  _tenants.value = [];
  _price.value = possiblePriceRange.value.slice();
  _distance.value = distanceRange.value[1];
  _customFieldValues.value = {};

  const filter = {};

  filter.inclNoSuitable = _includeNonSuitable.value;
  filter.pubEv = _onlyPublicEvents.value;
  filter.regEv = _onlyRegistrationNeededEvents.value;
  filter.cat = _categories.value;
  filter.cities = _cities.value;
  filter.tenants = _tenants.value;
  filter.distance = distanceRange.value[1];

  const sameAsPossible =
    _price.value?.length === 2 &&
    _price.value[0] === possiblePriceRange.value[0] &&
    _price.value[1] === possiblePriceRange.value[1];

  filter.price = sameAsPossible ? [] : _price.value;

  filter.customFields = {};

  emit("filter", filter);
}

// Custom Field Filter
const { aggregated: customFieldFilters } = useCustomFieldFilters(
  searchResults,
  {
    position: "sidebar",
    facetItems: (fieldId) => facetMatches(`cf:${fieldId}`),
  },
);
const sortedCustomFieldFilters = computed(() =>
  customFieldFilters.value.slice().sort((a, b) => {
    if (a.filterType === "checkbox" && b.filterType !== "checkbox") return -1;
    if (a.filterType !== "checkbox" && b.filterType === "checkbox") return 1;
    return 0;
  }),
);

const _customFieldValues = ref({ ...(props.customFields || {}) });

function onCustomFieldChange() {
  instantFilter();
}
</script>
<style scoped></style>
