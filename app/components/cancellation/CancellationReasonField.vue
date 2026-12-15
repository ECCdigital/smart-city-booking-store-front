<template>
  <UFormField
    :ui="fieldUi"
    :label="$t('booking.cancellation.reason')"
    :error="error"
    required
  >
    <UTextarea
      :id="inputId"
      v-model="reason"
      :rows="3"
      autoresize
      :placeholder="$t('booking.cancellation.reasonPlaceholder')"
      :disabled="disabled"
      class="w-full"
    />
  </UFormField>
</template>

<script setup>
/** The mandatory reason of a cancellation. */

defineProps({
  /** The message below the field, where something is wrong with it. */
  error: {
    type: String,
    default: undefined,
  },
  disabled: {
    type: Boolean,
    default: false,
  },
  /** The id of the textarea, where the caller moves the focus there. */
  inputId: {
    type: String,
    default: undefined,
  },
  fieldUi: {
    type: Object,
    default: undefined,
  },
});

const reason = defineModel({ type: String, required: true });
</script>
