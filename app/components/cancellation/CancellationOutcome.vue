<template>
  <div class="grid gap-4 md:gap-10 lg:grid-cols-[minmax(0,1fr)_18rem]">
    <article
      role="status"
      :aria-labelledby="headingId"
      class="rounded-md bg-gray-50 p-6 dark:bg-gray-900/60 md:p-8"
    >
      <span
        class="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-900 dark:bg-amber-900/60 dark:text-amber-100"
      >
        <UIcon :name="icon" class="h-3.5 w-3.5" />
        {{ badge }}
      </span>

      <h2
        :id="headingId"
        ref="heading"
        tabindex="-1"
        class="mt-4 rounded text-xl font-semibold text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:text-white md:text-2xl"
      >
        {{ title }}
      </h2>

      <div
        class="mt-3 space-y-3 text-sm leading-7 text-gray-600 dark:text-gray-300"
      >
        <slot />
      </div>

      <p class="mt-5 text-sm text-gray-600 dark:text-gray-300">
        {{ $t("booking.cancellationRequest.number") }}:
        <span class="font-mono font-semibold text-gray-800 dark:text-gray-100">
          #{{ bookingId }}
        </span>
      </p>
    </article>

    <aside class="lg:sticky lg:top-6 lg:self-start">
      <div class="rounded-lg bg-gray-50 px-5 py-6 dark:bg-gray-900/60">
        <!-- The account pages need a sign-in; a guest gets the start page. -->
        <UButton
          v-if="isLoggedIn"
          to="/account/bookings"
          color="primary"
          variant="subtle"
          block
          icon="i-lucide-book-marked"
        >
          {{ $t("booking.cancellationRequest.toBookings") }}
        </UButton>
        <UButton
          v-else
          to="/"
          color="primary"
          variant="subtle"
          block
          icon="i-lucide-home"
        >
          {{ $t("common.home") }}
        </UButton>
      </div>
    </aside>
  </div>
</template>

<script setup>
import { useAuthStore } from "~~/stores/auth.js";

/**
 * What came of a cancellation page, in place of its form. Right after
 * sending, the heading takes the focus, so that screen readers start here
 * (`focus()`). The default slot holds the paragraphs.
 */

defineProps({
  /** The state in a word or two, with its icon. */
  badge: {
    type: String,
    required: true,
  },
  icon: {
    type: String,
    default: "i-lucide-hourglass",
  },
  title: {
    type: String,
    required: true,
  },
  bookingId: {
    type: String,
    required: true,
  },
});

const headingId = "cancellation-outcome-heading";
const authStore = useAuthStore();
const isLoggedIn = computed(() => authStore.isLoggedIn);

const heading = useTemplateRef("heading");
defineExpose({
  focus: () => heading.value?.focus(),
});
</script>
