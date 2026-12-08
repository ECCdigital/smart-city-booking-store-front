<template>
  <!-- A modal from `lg` up, a sheet below it, like the door panel on this page. -->
  <component
    :is="overlay"
    v-model:open="open"
    :title="$t('mobileKey.contactsDialog.title')"
    :description="$t('mobileKey.contactsDialog.description')"
    v-bind="overlayProps"
  >
    <template #body>
      <div class="flex flex-col gap-4">
        <UInput
          v-model="searchQuery"
          icon="i-lucide-search"
          size="md"
          variant="outline"
          class="w-full"
          :placeholder="$t('mobileKey.contactsDialog.searchPlaceholder')"
          :aria-label="$t('mobileKey.contactsDialog.searchLabel')"
          :disabled="state !== STATE.READY"
          :ui="{ trailing: 'pe-0' }"
        >
          <template #trailing>
            <ClearButton
              :show-clear-button="!!searchQuery"
              @clear="searchQuery = ''"
            />
          </template>
        </UInput>

        <!-- The count of matches, read out when the search changes it. -->
        <p role="status" class="sr-only">
          {{ statusText }}
        </p>

        <div
          v-if="state === STATE.IDLE || state === STATE.LOADING"
          aria-busy="true"
          class="space-y-3"
        >
          <USkeleton v-for="i in SKELETON_ROWS" :key="i" class="h-10 w-full" />
        </div>

        <UAlert
          v-else-if="state === STATE.FAILED"
          color="error"
          variant="soft"
          icon="i-lucide-cloud-alert"
          :title="$t('mobileKey.contactsDialog.loadFailed')"
          :actions="[
            {
              label: $t('common.retry'),
              icon: 'i-lucide-refresh-cw',
              color: 'error',
              variant: 'link',
              onClick: load,
            },
          ]"
        />

        <ListEmptyState
          v-else-if="!entries.length"
          icon="i-lucide-search-x"
          :description="
            searchQuery
              ? $t('mobileKey.contactsDialog.noMatches')
              : $t('mobileKey.contactsDialog.noTenants')
          "
          class="py-8!"
        />

        <UAccordion
          v-else
          type="multiple"
          :items="accordionItems"
          :ui="{ trailingIcon: 'order-first me-2 ms-0' }"
        >
          <template #content="{ item }">
            <div class="space-y-4 sm:ms-6 pb-3 text-sm">
              <section
                v-for="section in item.sections"
                :key="section.id"
                :aria-labelledby="section.id"
              >
                <h3 :id="section.id" class="font-semibold mb-1.5">
                  {{ section.title }}
                  <span
                    v-if="section.isProvider"
                    class="font-normal text-neutral-600 dark:text-neutral-300"
                  >
                    ({{ $t("mobileKey.contactsDialog.provider") }})
                  </span>
                </h3>
                <SupportContactFields :contact="section.contact" />
              </section>
            </div>
          </template>
        </UAccordion>
      </div>
    </template>
  </component>
</template>

<script setup>
import ClearButton from "~/components/inputs/ClearButton.vue";
import SupportContactFields from "~/components/mobileKey/SupportContactFields.vue";
import ListEmptyState from "~/components/user/ListEmptyState.vue";
import { useTenants } from "~/composables/api/useTenants.js";
import { useBreakpointCheck } from "~/composables/utils/useBreakpointCheck.js";
import { useResponsiveOverlay } from "~/composables/utils/useResponsiveOverlay.js";
import { mobileKeyTenantContacts } from "~/utils/mobileKeyTenantContacts.js";

const open = defineModel("open", { type: Boolean, default: false });

const { t } = useI18n();
const { fetchTenants } = useTenants();
const { isGreaterThanLg } = useBreakpointCheck();
const { overlay, overlayProps } = useResponsiveOverlay(isGreaterThanLg, {
  title: "font-bold",
});

const STATE = Object.freeze({
  IDLE: "idle",
  LOADING: "loading",
  FAILED: "failed",
  READY: "ready",
});
const SKELETON_ROWS = 4;

const state = ref(STATE.IDLE);
const tenants = ref([]);
const searchQuery = ref("");

/**
 * The public tenant list, fresh on the first opening - not the tenant store,
 * whose access-app list leaves `usesDigitalKeys` out.
 */
async function load() {
  state.value = STATE.LOADING;
  try {
    tenants.value = (await fetchTenants()) ?? [];
    state.value = STATE.READY;
  } catch {
    state.value = STATE.FAILED;
  }
}

watch(
  open,
  (isOpen) => {
    if (isOpen && state.value === STATE.IDLE) {
      load();
    }
  },
  { immediate: true },
);

const entries = computed(() =>
  mobileKeyTenantContacts(tenants.value, searchQuery.value),
);

/** One accordion item per tenant: its general contact, then its providers. */
const accordionItems = computed(() =>
  entries.value.map((entry) => ({
    label: entry.tenantName,
    value: entry.tenantId,
    sections: [
      {
        id: `contact-${entry.tenantId}-general`,
        title: t("mobileKey.contactsDialog.generalContact"),
        contact: entry.contact,
        isProvider: false,
      },
      ...entry.providers.map((provider) => ({
        id: `contact-${entry.tenantId}-${provider.id}`,
        title: provider.name,
        contact: provider.contact,
        isProvider: true,
      })),
    ],
  })),
);

const statusText = computed(() => {
  if (state.value === STATE.LOADING) return t("mobileKey.contactsDialog.loading");
  if (state.value !== STATE.READY) return "";
  return t("mobileKey.contactsDialog.resultCount", entries.value.length);
});
</script>
