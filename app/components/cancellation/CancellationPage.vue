<template>
  <!-- Laid out like the withdrawal form (`pages/withdrawal/…`). -->
  <main
    id="main-content"
    class="min-h-screen bg-white dark:bg-gray-950"
    :aria-busy="busy ? 'true' : 'false'"
  >
    <div class="container py-8 lg:py-10">
      <header class="max-w-3xl">
        <h1
          class="text-2xl md:text-3xl font-bold text-gray-900 dark:text-white"
        >
          {{ title }}
        </h1>
        <p
          v-if="intro"
          class="mt-3 text-sm leading-6 text-gray-600 dark:text-gray-300"
        >
          {{ intro }}
        </p>
      </header>

      <div class="mt-6 md:mt-8 border-t border-gray-100 dark:border-gray-800" />

      <div class="mt-6 md:mt-8">
        <!-- Loading: announced once. -->
        <div
          v-if="loading"
          role="status"
          class="flex min-h-[18rem] flex-col items-center justify-center rounded-2xl bg-gray-50 p-6 text-center dark:bg-gray-900/60"
        >
          <UIcon
            name="i-lucide-loader-2"
            class="h-10 w-10 animate-spin text-primary-500"
          />
          <p class="mt-4 text-sm text-gray-600 dark:text-gray-300">
            {{ loadingText }}
          </p>
        </div>
        <slot v-else />
      </div>
    </div>
  </main>
</template>

<script setup>
/**
 * The frame of the pages a cancellation link opens: the heading and, while
 * the page loads, the box that says so. What came of it goes into the
 * default slot.
 */

defineProps({
  title: {
    type: String,
    required: true,
  },
  /** Below the heading, only where there is something to do. */
  intro: {
    type: String,
    default: "",
  },
  loading: {
    type: Boolean,
    default: false,
  },
  loadingText: {
    type: String,
    required: true,
  },
  /** Loading, or a click still at work. */
  busy: {
    type: Boolean,
    default: false,
  },
});
</script>
