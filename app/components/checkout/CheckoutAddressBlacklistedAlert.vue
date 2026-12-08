<template>
  <UAlert
    color="error"
    variant="soft"
    :icon="registration ? 'i-lucide-circle-x' : 'i-lucide-alert-triangle'"
    :role="registration ? undefined : 'alert'"
    :ui="registration ? undefined : CHECKOUT_ERROR_UI"
    :title="
      t(
        registration
          ? 'checkout.address_blacklisted_registration_title'
          : 'checkout.address_blacklisted_title',
      )
    "
  >
    <template #description>
      <!-- The booking's refusal is the cause and the action of its code;
           the registration has one text of its own. -->
      <p>
        <template v-if="!registration"
          >{{ t("checkout.address_blacklisted.cause") }}{{ " " }}</template
        >
        <i18n-t
          :keypath="
            registration
              ? 'checkout.address_blacklisted_registration'
              : 'checkout.address_blacklisted.action'
          "
          scope="global"
          tag="span"
        >
          <template #contact>
            <span v-if="mailAddress">
              <!-- Wraps as a whole first, breaks only when longer than a line. -->
              <a
                :href="`mailto:${mailAddress}`"
                class="font-bold underline select-all [overflow-wrap:anywhere]"
                >{{ mailAddress }}</a
              ><UButton
                class="ms-1 align-middle"
                icon="i-lucide-copy"
                size="xs"
                color="neutral"
                variant="ghost"
                :aria-label="t('checkout.address_blacklisted_copy')"
                @click="copyMailAddress"
              />
            </span>
            <template v-else>
              {{ t("checkout.address_blacklisted_operator") }}
            </template>
          </template>
        </i18n-t>
      </p>
    </template>
  </UAlert>
</template>

<script setup>
/**
 * The refusal of an address on the blacklist: it
 * stays where the booking is sent, and the instance's mail address in it
 * opens a mail or is copied. Without one it names the operator of the
 * offer. The registration shows it with a title
 * and a notice of its own.
 */
import { useNotification } from "~/composables/useNotification.js";

const props = defineProps({
  /** The instance's mail address from the refusal, trimmed; empty without one. */
  mailAddress: { type: String, default: "" },
  /** The refusal of a registration instead of a booking. */
  registration: { type: Boolean, default: false },
});

/**
 * The look of the other refusals of the checkout: a red box with a border,
 * a darker title and the text beneath it.
 */
const CHECKOUT_ERROR_UI = Object.freeze({
  root: "items-start gap-3 rounded-xl border-2 border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-950",
  // Iconify sizes an icon to 1em ahead of `size-5`: 20px through the font.
  icon: "mt-0.5 text-xl text-red-600 dark:text-red-400",
  title: "text-base font-semibold text-red-800 dark:text-red-200",
  description: "mt-1 text-sm opacity-100 text-red-700 dark:text-red-300",
});

const { t } = useI18n();
const notification = useNotification();

async function copyMailAddress() {
  try {
    await navigator.clipboard.writeText(props.mailAddress);
    notification.success(t("checkout.address_blacklisted_copied"));
  } catch {
    notification.error(t("checkout.address_blacklisted_copy_failed"));
  }
}
</script>
