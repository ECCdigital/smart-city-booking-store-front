<template>
  <!--
    The withdrawal of a private customer, beside the cancellation: the form
    here, or a prepared mail to the tenant where
    the instance has no storefront. Shown only where the backend offers it
    and no withdrawal request is open (`withdrawalTargetOf`). The hint is a
    tooltip for the pointer and the button's description for screen readers.
  -->
  <div v-if="target" class="mb-5">
    <UTooltip :text="hint">
      <span class="inline-block">
        <UButton
          color="neutral"
          variant="soft"
          :icon="target.kind === 'form' ? 'i-lucide-file-pen-line' : 'i-lucide-mail'"
          :to="target.kind === 'form' ? target.to : undefined"
          :href="target.kind === 'mail' ? target.href : undefined"
          :external="target.kind === 'mail'"
          :aria-describedby="hintId"
        >
          {{ $t("booking.withdrawal.action") }}
        </UButton>
      </span>
    </UTooltip>
    <span :id="hintId" hidden>{{ hint }}</span>
  </div>
</template>

<script setup>
import {
  withdrawalHintKeyOf,
  withdrawalTargetOf,
} from "~/utils/bookingWithdrawal.js";

const props = defineProps({
  booking: {
    type: Object,
    required: true,
  },
});

const { t } = useI18n();
const hintId = useId();

const target = computed(() => withdrawalTargetOf(props.booking));
const hint = computed(() => t(withdrawalHintKeyOf(target.value)));
</script>
