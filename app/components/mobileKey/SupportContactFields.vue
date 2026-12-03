<template>
  <!--
    A contact as a list of labelled fields, nothing for an empty one; phone
    and email are links. Without any field, a sentence says so. The link text
    takes the strong neutral colour and the instance's primary only its
    underline: a light primary (#00bcd4) on white would miss the 4.5:1 of
    WCAG 1.4.3.
  -->
  <dl v-if="fields.length" class="space-y-1.5">
    <div
      v-for="field in fields"
      :key="field.key"
      class="flex flex-wrap items-start gap-x-2"
    >
      <dt class="flex items-start gap-2 shrink-0">
        <UIcon
          :name="field.icon"
          class="size-4 mt-0.5 shrink-0 text-primary"
          aria-hidden="true"
        />
        {{ field.label }}:
      </dt>
      <dd class="min-w-0 break-words">
        <a
          v-if="field.href"
          :href="field.href"
          class="text-highlighted font-bold underline underline-offset-2 decoration-primary decoration-2 hover:decoration-[3px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded-sm"
        >
          {{ field.value }}
        </a>
        <template v-else>{{ field.value }}</template>
      </dd>
    </div>
  </dl>
  <p v-else class="text-neutral-600 dark:text-neutral-300">
    {{ $t("mobileKey.contactsDialog.noContact") }}
  </p>
</template>

<script setup>
const props = defineProps({
  /** `{ name, phone, email }`, as `contactOf` in `~/utils/emergencyHelp.js` gives it. */
  contact: { type: Object, required: true },
});

const { t } = useI18n();

const FIELDS = Object.freeze([
  { key: "name", icon: "i-lucide-user" },
  {
    key: "phone",
    icon: "i-lucide-phone",
    href: (value) => `tel:${value.replace(/\s+/g, "")}`,
  },
  { key: "email", icon: "i-lucide-mail", href: (value) => `mailto:${value}` },
]);

const fields = computed(() =>
  FIELDS.map((field) => ({ field, value: props.contact[field.key]?.trim() }))
    .filter(({ value }) => value)
    .map(({ field, value }) => ({
      key: field.key,
      icon: field.icon,
      label: t(`mobileKey.supportContact.${field.key}`),
      value,
      href: field.href?.(value) ?? null,
    })),
);
</script>
