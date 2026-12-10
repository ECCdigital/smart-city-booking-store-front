<template>
  <UAlert
    color="error"
    variant="soft"
    icon="i-lucide-alert-triangle"
    role="alert"
    :ui="CHECKOUT_ERROR_UI"
    :title="t('checkout.end_before_start_title')"
    :description="checkoutError(refusal).text"
  />
</template>

<script setup>
/**
 * The refusal of a period whose end is not after its start, right below the
 * inputs of the period, with the cause and the action of its code; it looks
 * like the other refusals of the checkout.
 */
import { useCheckoutErrorMessage } from "~/composables/checkout/useCheckoutErrorMessage.js";
import { CHECKOUT_ERROR_UI } from "~/utils/checkoutErrorUi.js";
import { END_BEFORE_START } from "~/utils/checkoutErrors.js";

const { t } = useI18n();
const checkoutError = useCheckoutErrorMessage();
const refusal = { reason: END_BEFORE_START };
</script>
