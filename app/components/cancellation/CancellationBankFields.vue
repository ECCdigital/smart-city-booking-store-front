<template>
  <div class="flex flex-col gap-3">
    <div>
      <p class="text-sm font-semibold">
        {{ $t("booking.cancellation.bankTitle") }}
      </p>
      <p class="text-sm text-gray-500 dark:text-gray-400">
        {{
          $t(
            several
              ? "booking.cancellation.several.bankHint"
              : "booking.cancellation.bankHint",
          )
        }}
      </p>
    </div>

    <!--
      The fields sit inside the option that asks for them, so choosing
      it folds them out in place. The card is a label; clicks and keys
      in the fields stay with the fields (interactive descendants).
    -->
    <URadioGroup
      v-model="form.bankMode"
      :items="bankModeItems"
      variant="card"
      color="secondary"
      :disabled="disabled"
      :ui="{ description: 'w-full' }"
    >
      <template #description="{ item }">
        {{ item.description }}
        <div
          v-if="
            item.value === BANK_MODE.FORM && form.bankMode === BANK_MODE.FORM
          "
          class="flex flex-col gap-3 mt-3 pt-3 border-t border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white"
        >
          <UFormField
            :ui="fieldUi"
            :label="$t('booking.cancellation.accountHolder')"
          >
            <UInput
              v-model="form.accountHolder"
              autocomplete="name"
              :disabled="disabled"
              class="w-full"
            />
          </UFormField>
          <UFormField
            :ui="fieldUi"
            :label="$t('booking.cancellation.iban')"
            :error="errors.iban"
          >
            <UInput
              :id="inputIds.iban"
              v-model="iban"
              placeholder="DE89 3704 0044 0532 0130 00"
              autocomplete="off"
              spellcheck="false"
              :disabled="disabled"
              class="w-full"
            />
          </UFormField>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <UFormField
              :ui="fieldUi"
              :label="
                $t('booking.cancellation.bic') +
                ' (' +
                $t('common.optional') +
                ')'
              "
              :error="errors.bic"
            >
              <UInput
                :id="inputIds.bic"
                v-model="bic"
                placeholder="COBADEFFXXX"
                autocomplete="off"
                spellcheck="false"
                :disabled="disabled"
                class="w-full"
              />
            </UFormField>
            <UFormField
              :ui="fieldUi"
              :label="
                $t('booking.cancellation.bankName') +
                ' (' +
                $t('common.optional') +
                ')'
              "
            >
              <UInput
                v-model="form.bankName"
                :disabled="disabled"
                class="w-full"
              />
            </UFormField>
          </div>
        </div>
      </template>
    </URadioGroup>
  </div>
</template>

<script setup>
import { BANK_MODE } from "~/utils/cancellationForm.js";
import { formatIban, normalizeBic } from "~/utils/iban.js";

/**
 * How the refund of a paid booking reaches the customer: the bank details
 * now, or a word by e-mail. Writes the bank fields of the form
 * (`emptyCancellationForm`).
 */

const props = defineProps({
  tenantName: {
    type: String,
    required: true,
  },
  /** The messages below `iban` and `bic`, where something is wrong. */
  errors: {
    type: Object,
    default: () => ({}),
  },
  /** The refund is that of several dates of a series. */
  several: {
    type: Boolean,
    default: false,
  },
  disabled: {
    type: Boolean,
    default: false,
  },
  /** The ids of `iban` and `bic`, where the caller moves the focus there. */
  inputIds: {
    type: Object,
    default: () => ({}),
  },
  fieldUi: {
    type: Object,
    default: undefined,
  },
});

const form = defineModel("form", { type: Object, required: true });

const { t } = useI18n();

const bankModeItems = computed(() => [
  {
    value: BANK_MODE.FORM,
    label: t("booking.cancellation.bankModeForm"),
    description: t("booking.cancellation.bankModeFormDescription"),
  },
  {
    value: BANK_MODE.EMAIL,
    label: t("booking.cancellation.bankModeEmail"),
    description: t("booking.cancellation.bankModeEmailDescription", {
      tenant: props.tenantName,
    }),
  },
]);

/** The IBAN as typed, kept in groups of four; the BIC upper case. */
const iban = computed({
  get: () => form.value.iban,
  set: (value) => {
    form.value.iban = formatIban(value);
  },
});
const bic = computed({
  get: () => form.value.bic,
  set: (value) => {
    form.value.bic = normalizeBic(value);
  },
});
</script>
