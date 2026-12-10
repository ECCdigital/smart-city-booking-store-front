<template>
  <div>
    <UCheckboxGroup
      :id="groupId"
      v-model="model"
      color="secondary"
      :items="visibleItems"
      :legend="legend"
      :ui="{ label: 'text-base', legend: 'mb-3 text-base font-normal' }"
      @change="onChange"
    >
      <template #label="{ item }">
        <div class="flex">
          {{ item.label }}
          <span
            v-if="item.count !== null && item.count !== undefined"
            class="text-gray-500 ml-2 text-sm content-center"
            >({{ item.count }})</span
          >
        </div>
      </template>
    </UCheckboxGroup>
    <div v-if="hasMoreButton" class="flex justify-center w-full mt-2">
      <!--
        One toggle instead of two swapping buttons, so keyboard focus stays
        on it when the list opens or closes.
      -->
      <UButton
        :label="expanded ? $t('common.showLess') : $t('common.showAll')"
        color="primary"
        variant="ghost"
        :aria-expanded="expanded"
        :aria-controls="groupId"
        @click="toggleExpanded"
      />
    </div>
  </div>
</template>
<script setup>
const model = defineModel({
  type: [String, Array],
  required: true,
});

const props = defineProps({
  items: {
    type: Array,
    default: () => [],
  },
  // Name of the group, rendered as the legend of its fieldset.
  legend: {
    type: String,
    default: undefined,
  },
  useMoreButton: {
    type: Boolean,
    default: false,
  },
});
const emit = defineEmits(["change"]);

const COLLAPSED_COUNT = 5;
const expanded = ref(false);
const groupId = useId();

const hasMoreButton = computed(
  () => props.useMoreButton && props.items.length > COLLAPSED_COUNT,
);

function selectedValues() {
  if (Array.isArray(model.value)) return model.value;
  return model.value ? [model.value] : [];
}

function isSelected(value) {
  return selectedValues().includes(value);
}

// Values shown beyond the first few while collapsed: every selected one, and
// one the person just deselected here stays until the list is toggled, so the
// checkbox that has focus does not vanish. A change from outside, such as
// resetting the filter, keeps only the selected ones.
const pinned = ref(new Set(selectedValues()));
let changedHere = false;
watch(
  model,
  () => {
    const selected = selectedValues();
    pinned.value = changedHere
      ? new Set([...pinned.value, ...selected])
      : new Set(selected);
    changedHere = false;
  },
  { deep: true },
);

function toggleExpanded() {
  expanded.value = !expanded.value;
  pinned.value = new Set(selectedValues());
}

// Items keep the order they arrive in. Collapsed, the list shows the first
// few plus the pinned ones, so a selection is never hidden behind
// "Show all". An option without hits is greyed out unless it is selected,
// so it can still be deselected.
const visibleItems = computed(() =>
  props.items
    .filter(
      (item, index) =>
        !hasMoreButton.value ||
        expanded.value ||
        index < COLLAPSED_COUNT ||
        pinned.value.has(item.value),
    )
    .map((item) => ({
      ...item,
      disabled: item.count === 0 && !isSelected(item.value),
    })),
);

function onChange() {
  changedHere = true;
  emit("change", model.value);
}
</script>

<style scoped></style>
