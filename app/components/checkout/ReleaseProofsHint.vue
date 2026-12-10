<template>
  <!-- The proofs due before the release, on the page
       „Buchungsstatus“: each by its label, the optional ones marked, and the
       way to hand them in - „Jetzt einreichen“ at a booking of the person
       signed in, the mail otherwise. Renders nothing without fields.
       From `lg` on the button stands at the right, in line with the buttons
       of the page's side card: that card is 18rem wide with 1.25rem padding,
       so the hint keeps the same right padding, less its border, and a
       15.5rem column. Its left padding, less the border, matches the other
       boxes of the page, so their texts start on one line. -->
  <section
    v-if="fields.length"
    :aria-labelledby="headingId"
    class="mt-5 grid gap-4 rounded-xl border border-amber-300 bg-amber-50 px-[calc(1.5rem-1px)] py-5 dark:border-amber-300 dark:bg-amber-950/30 md:px-[calc(2.5rem-1px)] lg:pr-[calc(1.25rem-1px)]"
    :class="canSubmit ? 'lg:grid-cols-[minmax(0,1fr)_15.5rem] lg:gap-10' : ''"
    data-test="release-proofs-hint"
  >
    <div class="flex items-start gap-4">
      <!-- Hidden below `md` for the text's room. On the wrapper: the icon's
           own CSS is outside Tailwind's layers and would beat `hidden`. -->
      <span class="mt-1 hidden shrink-0 md:block" aria-hidden="true">
        <UIcon
          name="i-lucide-file-clock"
          class="block text-amber-800 dark:text-amber-300"
        />
      </span>
      <div class="min-w-0 flex-1">
        <h2
          :id="headingId"
          class="text-lg font-semibold text-gray-900 dark:text-white"
        >
          {{ t(`checkout.status.releaseProofs.${texts}.title`) }}
        </h2>
        <p class="mt-1 text-sm leading-6 text-gray-800 dark:text-gray-200">
          {{ t(`checkout.status.releaseProofs.${texts}.intro`) }}
        </p>
        <ul
          class="mt-3 list-disc space-y-1 pl-5 text-sm leading-6 text-gray-900 dark:text-gray-100"
          data-test="release-proofs-fields"
        >
          <li v-for="field in fields" :key="field.id">
            {{ field.label }}
            <span v-if="!field.required" class="text-gray-700 dark:text-gray-300">
              ({{ t("checkout.status.releaseProofs.optional") }})
            </span>
          </li>
        </ul>
        <p
          v-if="!canSubmit"
          class="mt-3 text-sm leading-6 text-gray-800 dark:text-gray-200"
        >
          {{ t("checkout.status.releaseProofs.guest") }}
        </p>
      </div>
    </div>
    <UButton
      v-if="canSubmit"
      :to="link"
      color="primary"
      block
      icon="i-lucide-upload"
      class="lg:self-center"
      data-test="release-proofs-submit"
    >
      {{ t("customerUploads.submitNow") }}
    </UButton>
  </section>
</template>
<script setup>
import { useTenantRoute } from "~/composables/useTenantRoute";
import { proofPageLink } from "~/utils/customerUploads.js";

const props = defineProps({
  /** The fields of `releaseUploadFieldsOf`. */
  fields: {
    type: Array,
    default: () => [],
  },
  /**
   * The booking „Jetzt einreichen“ opens „Nachweise einreichen“ at, one of
   * the person signed in; empty for the mail instead.
   */
  bookingId: {
    type: String,
    default: "",
  },
});

const { t } = useI18n();
const { tenantPath } = useTenantRoute();
const headingId = useId();

// Guests get the signed link by mail only.
const canSubmit = computed(() => !!props.bookingId);
// „Benötigt“ only where a field is required.
const texts = computed(() =>
  props.fields.some((field) => field.required) ? "required" : "optionalOnly"
);
const link = computed(() => proofPageLink(props.bookingId, null, tenantPath));
</script>
