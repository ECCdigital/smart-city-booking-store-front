<template>
  <div
    :role="tone === 'info' ? 'status' : 'alert'"
    class="max-w-3xl rounded-2xl p-6"
    :class="classes.box"
  >
    <h2
      ref="heading"
      tabindex="-1"
      class="rounded text-lg font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      :class="classes.title"
    >
      {{ title }}
    </h2>
    <p class="mt-2 text-sm leading-6" :class="classes.text">{{ text }}</p>
    <!-- The tenant's own words, line breaks kept. -->
    <p
      v-if="hint"
      class="mt-4 whitespace-pre-line break-words rounded-md bg-white px-4 py-3 text-sm leading-6 text-gray-900 dark:bg-gray-900 dark:text-gray-100"
    >
      {{ hint }}
    </p>
    <div v-if="$slots.default" class="mt-5">
      <slot />
    </div>
  </div>
</template>

<script setup>
/**
 * Why a cancellation page goes no further: the link does not count, the page
 * could not load, or the booking cannot be cancelled; with the tone `info`
 * what comes next. An action goes into the default slot.
 */

const TONES = {
  /** Something is wrong with the link or the loading. */
  error: {
    box: "bg-red-50 dark:bg-red-950/30",
    title: "text-red-900 dark:text-red-100",
    text: "text-red-800 dark:text-red-200",
  },
  /** The booking's own state stands in the way. */
  warning: {
    box: "bg-amber-50 dark:bg-amber-950/20",
    title: "text-amber-900 dark:text-amber-100",
    text: "text-amber-900 dark:text-amber-100",
  },
  /** Nothing is wrong: what happens next. */
  info: {
    box: "bg-gray-50 dark:bg-gray-900/60",
    title: "text-gray-900 dark:text-white",
    text: "text-gray-600 dark:text-gray-300",
  },
};

const props = defineProps({
  tone: {
    type: String,
    default: "error",
    validator: (value) => ["error", "warning", "info"].includes(value),
  },
  title: {
    type: String,
    required: true,
  },
  text: {
    type: String,
    required: true,
  },
  hint: {
    type: String,
    default: "",
  },
});

const classes = computed(() => TONES[props.tone]);

const heading = useTemplateRef("heading");
defineExpose({
  focus: () => heading.value?.focus(),
});
</script>
