<template>
  <!--
    The withdrawal terms in the checkout's last step, a row of the payment
    section's list under the cancellation terms, laid out like them: label
    beside the text where the column is wide, a disclosure on narrow
    screens. The same text for every booking, private
    or business, paid or free, and the tenant's right of withdrawal as a
    link where it has filed one.
  -->
  <div class="grid grid-cols-1 xl:grid-cols-[9rem_1fr] gap-x-8 gap-y-1">
    <!-- Narrow screens show the label in the disclosure's summary. -->
    <dt
      class="text-sm text-gray-500 dark:text-gray-400"
      :class="{ 'sr-only': !wide }"
    >
      {{ $t("checkout.review.withdrawalLabel") }}
    </dt>
    <dd class="text-sm text-gray-900 dark:text-white min-w-0">
      <div v-if="wide">
        <p>{{ $t("checkout.review.withdrawalTerms") }}</p>
        <a
          v-if="documentUrl"
          :href="documentUrl"
          target="_blank"
          rel="noopener noreferrer"
          :class="linkClass"
        >
          {{ $t("checkout.review.withdrawalDocument") }}
          <span class="sr-only">{{ $t("checkout.review.opensInNewTab") }}</span>
          <UIcon
            name="i-lucide-external-link"
            class="size-3.5"
            aria-hidden="true"
          />
        </a>
      </div>
      <!-- Keyboard, focus and the open state come with <details>, as with
           the cancellation terms beside it. -->
      <details
        v-else
        class="group"
        :open="isOpen"
        @toggle="isOpen = $event.target.open"
      >
        <summary
          class="list-none [&::-webkit-details-marker]:hidden flex items-center justify-between gap-3 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <!-- The label stays in the summary's name: „Widerrufsbedingungen
               Anzeigen“ says on its own what the button opens. The space
               keeps both words apart in that name. -->
          <span class="text-gray-500 dark:text-gray-400">
            {{ $t("checkout.review.withdrawalLabel") }} </span>{{ " " }}
          <span
            class="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:text-primary/75 transition-colors"
          >
            {{
              isOpen
                ? $t("checkout.review.hideWithdrawalTerms")
                : $t("checkout.review.showWithdrawalTerms")
            }}
            <UIcon
              name="i-lucide-chevron-down"
              size="14"
              class="group-open:rotate-180 transition-transform"
              aria-hidden="true"
            />
          </span>
        </summary>
        <div class="mt-3">
          <p>{{ $t("checkout.review.withdrawalTerms") }}</p>
          <a
            v-if="documentUrl"
            :href="documentUrl"
            target="_blank"
            rel="noopener noreferrer"
            :class="linkClass"
          >
            {{ $t("checkout.review.withdrawalDocument") }}
            <span class="sr-only">{{
              $t("checkout.review.opensInNewTab")
            }}</span>
            <UIcon
              name="i-lucide-external-link"
              class="size-3.5"
              aria-hidden="true"
            />
          </a>
        </div>
      </details>
    </dd>
  </div>
</template>

<script setup>
import { ref } from "vue";

defineProps({
  /** The tenant's right of withdrawal, already checked (`rightOfWithdrawalUrlOf`); `null` without one. */
  documentUrl: {
    type: String,
    default: null,
  },
  /** Whether the column is wide: label beside the text, else a disclosure. */
  wide: {
    type: Boolean,
    default: true,
  },
});

const isOpen = ref(false);

// The link is told apart by its underline, not by colour. Its text keeps the
// colour of the body text: the tenant's primary colour can fall below 4.5:1
// on white, so only the underline carries it. The hidden text says, as the
// icon shows, that it opens in a new tab.
const linkClass =
  "mt-2 inline-flex items-center gap-1 font-medium text-gray-900 dark:text-white underline decoration-primary decoration-2 underline-offset-4 hover:decoration-[3px] rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current";
</script>
