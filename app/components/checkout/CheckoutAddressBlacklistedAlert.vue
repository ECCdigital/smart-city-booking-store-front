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
import { CHECKOUT_ERROR_UI } from "~/utils/checkoutErrorUi.js";

const props = defineProps({
  /** The instance's mail address from the refusal, trimmed; empty without one. */
  mailAddress: { type: String, default: "" },
  /** The refusal of a registration instead of a booking. */
  registration: { type: Boolean, default: false },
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
