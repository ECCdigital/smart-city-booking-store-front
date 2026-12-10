<template>
  <UAlert
    color="error"
    variant="soft"
    icon="i-lucide-alert-triangle"
    role="alert"
    :ui="CHECKOUT_ERROR_UI"
    :title="
      t(
        booked
          ? 'checkout.completion_alert.title_booked'
          : 'checkout.completion_alert.title',
      )
    "
  >
    <template #description>
      <!-- The action names the provider with its contact in the sentence;
           phone and mail are links in it. -->
      <p>
        <template v-if="title">{{ title }}: </template>{{ message.cause
        }}{{ " " }}<i18n-t :keypath="message.actionKey" scope="global" tag="span">
          <template #provider>
            {{ message.provider.base
            }}<template v-if="message.provider.details.length">
              ({{ "" }}<template
                v-for="(detail, index) in message.provider.details"
                :key="index"
                ><template v-if="index > 0">, </template
                ><a
                  v-if="detail.href"
                  :href="detail.href"
                  translate="no"
                  :class="[
                    LINK_CLASS,
                    // A phone number is read as one; a long mail may break.
                    detail.href.startsWith('tel:') && 'whitespace-nowrap',
                  ]"
                  >{{ detail.text }}</a
                ><template v-else>{{ detail.text }}</template></template
              >)</template
            >
          </template>
        </i18n-t>
      </p>
      <!-- The booking numbers stay on the page to be noted at any pace;
           they are no words of the language. -->
      <dl v-if="booked" class="mt-2 grid grid-cols-[auto_1fr] gap-x-2">
        <dt>
          {{
            t(
              "checkout.completion_alert.booking_number",
              message.bookingIds.length,
            )
          }}:
        </dt>
        <dd
          translate="no"
          class="font-mono font-semibold text-red-800 dark:text-red-200 select-all [overflow-wrap:anywhere]"
        >
          {{ message.bookingIds.join(", ") }}
        </dd>
      </dl>
    </template>
  </UAlert>
</template>

<script setup>
/**
 * A completion that failed in a way the booker cannot fix: the booking that
 * stands while its payment is open, or a technical failure. Its action names
 * the provider's general contact to ask, and it stays on the review step
 * instead of a toast that vanishes, so the booking number and the contact
 * can be read, noted and used at any pace.
 */
import { CHECKOUT_ERROR_UI } from "~/utils/checkoutErrorUi.js";

const props = defineProps({
  /** The message of `checkoutErrorMessage` at the completion. */
  message: { type: Object, required: true },
  /** The offer the message belongs to, if the refusal names one. */
  title: { type: String, default: "" },
});

// Links in the darker red of the title, underlined, so they are told apart
// from the text by more than their colour; a ring at the keyboard's focus.
const LINK_CLASS =
  "font-semibold text-red-800 dark:text-red-200 underline underline-offset-2 hover:no-underline [overflow-wrap:anywhere] rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current";

const { t } = useI18n();

const booked = computed(() => props.message.bookingIds?.length > 0);
</script>
