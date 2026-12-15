<template>
  <!--
    The provider of a booking on „Buchungsstatus“: its name, and behind it a soft icon button like the one behind the
    bookable's name on the booking details. The button opens the provider's
    contact in a dialog - a modal from `sm` up, a sheet from the bottom below,
    like the cancellation dialog. The dialog traps focus, closes by Escape or
    its close button and hands focus back to the button. Without any contact
    field the button is left out; without a name nothing shows.
  -->
  <div v-if="name" class="text-sm text-gray-500 dark:text-gray-400">
    <p class="flex items-center">
      <span>
        {{ $t("checkout.status.providerLabel") }}:
        <span class="font-semibold text-gray-700 dark:text-gray-200">
          {{ name }}
        </span>
      </span>
      <UTooltip
        v-if="showContact"
        :text="$t('checkout.status.providerContactShow')"
        class="ml-2"
      >
        <UButton
          icon="i-lucide-phone-log"
          :aria-label="$t('checkout.status.providerContactShow')"
          aria-haspopup="dialog"
          variant="soft"
          class="text-gray-700 dark:text-gray-300"
          data-test="provider-contact-toggle"
          @click="open = true"
        />
      </UTooltip>
    </p>

    <component
      :is="overlay"
      v-if="showContact"
      v-model:open="open"
      :title="name"
      :description="$t('checkout.status.providerContactDescription')"
      v-bind="overlayProps"
    >
      <template #body>
        <div class="text-sm" data-test="provider-contact">
          <SupportContactFields :contact="contact" />
        </div>
      </template>
    </component>
  </div>
</template>

<script setup>
import { hasContact, tenantContactOf } from "~/utils/emergencyHelp.js";
import { useBreakpointCheck } from "~/composables/utils/useBreakpointCheck.js";
import { useResponsiveOverlay } from "~/composables/utils/useResponsiveOverlay.js";
import SupportContactFields from "~/components/mobileKey/SupportContactFields.vue";

const props = defineProps({
  /**
   * The tenant the booking speaks for, as `bookingTenantOf` in
   * `~/utils/bookingTenant.js` gives it, or nothing when nobody knows it.
   */
  tenant: { type: Object, default: null },
});

const open = ref(false);

const { isGreaterThanSm } = useBreakpointCheck();
const { overlay, overlayProps } = useResponsiveOverlay(isGreaterThanSm, {
  title: "font-bold",
});

const name = computed(() => props.tenant?.name?.trim() || "");
const contact = computed(() => tenantContactOf(props.tenant));
const showContact = computed(() => hasContact(contact.value));
</script>
