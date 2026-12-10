<script setup>
import { isBusinessContact } from "~/utils/businessBooking.js";

const props = defineProps({
  requiredFieldKeys: {
    type: Array,
    default: () => [],
  },
  attachments: {
    type: Array,
    default: () => [],
  },
  commentRequired: {
    type: Boolean,
    default: false,
  },
});

const contact = defineModel("contact", {
  type: Object,
  required: true,
});

const comment = defineModel("comment", {
  type: String,
  default: "",
});

const isAddressMenuOpen = ref(false);
const isCityMenuOpen = ref(false);

const attachmentAccepted = defineModel("attachmentAccepted", {
  type: Object,
  default: () => ({}),
});

const { t, locale } = useI18n();

const emailChanged = ref(false);
const isValidEmail = computed(() => {
  const email = contact.value.email;
  if (!email) {
    return true;
  }
  if (typeof email !== "string") return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
});

const requiredAttachmentCount = computed(
  () => props.attachments.filter((att) => att?.required === true).length,
);

const selectedAddressSuggestion = ref(null);
const addressLookupQuery = ref("");
const cityLookupQuery = ref("");
const addressSuggestions = ref([]);
const isAddressLookupLoading = ref(false);
const addressMissingStreet = ref(false);
const addressInputKey = ref(0);
const addressMenu = useTemplateRef("addressMenu");
let addressLookupDebounce = null;
let cityLookupDebounce = null;

/** Follows the company until the booker sets the checkbox. */
const isBusiness = computed({
  get: () => isBusinessContact(contact.value),
  set: (value) => {
    contact.value.isBusiness = Boolean(value);
  },
});

function isRequired(key) {
  return props.requiredFieldKeys.includes(key);
}

function setAttachmentChecked(id, value) {
  attachmentAccepted.value = {
    ...attachmentAccepted.value,
    [id]: value,
  };
}

function attachmentTypeLabel(type) {
  const key = `checkout.attachmentTypes.${type}`;
  const translated = t(key);
  return translated === key ? type : translated;
}

function normalizeStreet(address = {}) {
  return [address.road, address.house_number].filter(Boolean).join(" ").trim();
}

function normalizeCity(address = {}) {
  return (
    address.city ||
    address.town ||
    address.village ||
    address.municipality ||
    address.county ||
    ""
  );
}

function toAddressSuggestion(item) {
  const address = item?.address || {};
  const street = normalizeStreet(address);
  const city = normalizeCity(address);
  const zipCode = address.postcode || "";

  return {
    label:
      item.display_name || [street, zipCode, city].filter(Boolean).join(", "),
    street,
    zipCode,
    city,
  };
}

async function searchAddressSuggestions(query) {
  const trimmed = query?.trim();
  if (!trimmed || trimmed.length < 3) {
    addressSuggestions.value = [];
    return;
  }

  isAddressLookupLoading.value = true;
  try {
    const isGerman = locale.value?.startsWith("de");

    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("q", trimmed);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("addressdetails", "1");
    url.searchParams.set("limit", "20");
    url.searchParams.set("dedupe", "0");
    url.searchParams.set("accept-language", isGerman ? "de" : "en");

    const data = await $fetch(url.toString(), {
      headers: {
        "Accept-Language": isGerman ? "de" : "en",
      },
    });

    if (!Array.isArray(data) || data.length === 0) {
      addressSuggestions.value = [];
      return;
    }

    //toDo - weiter einschränken??!? Weniger Detailliert!
    const filtered = data.filter((item) => {
      const a = item.address || {};
      return (
        a.road ||
        a.house_number ||
        a.city ||
        a.town ||
        a.village ||
        a.hamlet ||
        a.suburb ||
        a.postcode ||
        item.class === "place" ||
        item.class === "highway" ||
        item.class === "building"
      );
    });

    filtered.sort(
      (a, b) => (Number(b.importance) || 0) - (Number(a.importance) || 0),
    );

    addressSuggestions.value = filtered
      .slice(0, 8)
      .map((item) => toAddressSuggestion(item));
  } catch {
    addressSuggestions.value = [];
  } finally {
    isAddressLookupLoading.value = false;
  }
}

watch([addressLookupQuery, cityLookupQuery], ([addressQuery, cityQuery]) => {
  clearTimeout(addressLookupDebounce);
  clearTimeout(cityLookupDebounce);

  const query = (addressQuery || cityQuery || "").trim();

  if (query.length < 3) {
    addressSuggestions.value = [];
    return;
  }

  if (addressQuery?.trim()) {
    addressLookupDebounce = setTimeout(() => {
      searchAddressSuggestions(addressQuery);
    }, 300);
  }

  if (cityQuery?.trim()) {
    cityLookupDebounce = setTimeout(() => {
      searchAddressSuggestions(cityQuery);
    }, 300);
  }
});

onBeforeUnmount(() => {
  clearTimeout(addressLookupDebounce);
  clearTimeout(cityLookupDebounce);
});

function resolveAddressSuggestion(suggestion) {
  if (suggestion == null) return null;
  if (typeof suggestion === "string") {
    return (
      addressSuggestions.value.find((item) => item.label === suggestion) || null
    );
  }
  return typeof suggestion === "object" ? suggestion : null;
}

/**
 * Takes street, postcode and city of a suggestion into the contact as text.
 * Picked in the street field, a suggestion without a road (a district, a
 * town) leaves the street empty and says so: the invoice needs a street.
 */
function onAddressSuggestionSelect(suggestion, field) {
  const resolved = resolveAddressSuggestion(suggestion);

  if (!resolved) return;

  selectedAddressSuggestion.value = resolved;

  if (field === "address") {
    contact.value.address = resolved.street || "";
    addressMissingStreet.value = !resolved.street;
  } else if (resolved.street) {
    contact.value.address = resolved.street;
  }
  if (resolved.zipCode) {
    contact.value.zipCode = resolved.zipCode;
  }
  if (resolved.city) {
    contact.value.city = resolved.city;
  }
}

/** Text typed and left without a pick counts as the pick it names exactly. */
function onAddressFocusOut() {
  isAddressMenuOpen.value = false;
  const typed = addressLookupQuery.value?.trim();
  if (selectedAddressSuggestion.value && !typed) return;

  const match = typed
    ? addressSuggestions.value.find((item) => item.label === typed)
    : null;
  if (match) {
    onAddressSuggestionSelect(match, "address");
    return;
  }
  contact.value.address = addressLookupQuery.value;
}

/**
 * What the street field shows: a picked suggestion without a road stays in
 * view by its label, while the street itself stays empty.
 */
const addressMenuValue = computed(() =>
  addressMissingStreet.value && selectedAddressSuggestion.value
    ? selectedAddressSuggestion.value
    : contact.value.address,
);

function clearAddress() {
  contact.value.address = "";
  addressLookupQuery.value = "";
  selectedAddressSuggestion.value = null;
  addressSuggestions.value = [];
  isAddressMenuOpen.value = false;
  addressMissingStreet.value = false;
  // The menu keeps its typed text; renewed, it shows the empty field. Focus
  // goes back into it, as the clear button goes with the old one.
  addressInputKey.value += 1;
  nextTick(() => addressMenu.value?.inputRef?.focus());
}

watch(
  () => contact.value.address,
  (value) => {
    if (typeof value === "string" && value.trim()) {
      addressMissingStreet.value = false;
    }
  },
);
</script>

<template>
  <div class="space-y-6">
    <UCard variant="soft" class="rounded-lg">
      <template #header>
        <h3 class="text-base font-semibold text-gray-900 dark:text-white">
          {{ $t("checkout.data.contactSectionTitle") }}
        </h3>
      </template>

      <div class="grid gap-3 sm:grid-cols-2">
        <UFormField :label="$t('common.firstName')" :required="true">
          <UInput
            v-model="contact.firstName"
            type="text"
            autocomplete="given-name"
            icon="i-lucide-user"
            class="w-full"
          />
        </UFormField>
        <UFormField :label="$t('common.lastName')" :required="true">
          <UInput
            v-model="contact.lastName"
            type="text"
            autocomplete="family-name"
            icon="i-lucide-user"
            class="w-full"
          />
        </UFormField>
        <UFormField
          class="sm:col-span-2"
          :label="$t('common.email')"
          :required="true"
          :error="
            emailChanged && !isValidEmail
              ? $t('checkout.data.invalidEmailHint')
              : undefined
          "
        >
          <UInput
            v-model="contact.email"
            type="email"
            autocomplete="email"
            icon="i-lucide-mail"
            size="xl"
            class="w-full"
            @blur="emailChanged = true"
          />
        </UFormField>
        <UFormField :label="$t('common.phone')" :required="isRequired('phone')">
          <UInput
            v-model="contact.phone"
            type="tel"
            autocomplete="tel"
            icon="i-lucide-phone"
            class="w-full"
          />
        </UFormField>
        <UFormField
          :label="$t('common.company')"
          :required="isRequired('company')"
        >
          <UInput
            v-model="contact.company"
            type="text"
            autocomplete="organization"
            icon="i-lucide-building-2"
            class="w-full"
          />
        </UFormField>

        <UFormField
          class="sm:col-span-2"
          :label="$t('common.address')"
          :required="isRequired('address')"
          :error="
            addressMissingStreet
              ? $t('checkout.data.addressMissingStreetHint')
              : undefined
          "
          :ui="{ error: 'text-red-700 dark:text-red-400' }"
        >
          <!-- Not v-model: the menu would put the picked suggestion object
               into the street; the handler takes only its text, the
               object stays in selectedAddressSuggestion. -->
          <UInputMenu
            ref="addressMenu"
            :key="addressInputKey"
            v-model:open="isAddressMenuOpen"
            v-model:search-term="addressLookupQuery"
            :model-value="addressMenuValue"
            :items="addressSuggestions"
            icon="i-lucide-map-pin"
            label-key="label"
            class="w-full"
            :loading="isAddressLookupLoading"
            ignore-filter
            :ui="{
              trailing: 'pe-1',
            }"
            @update:model-value="onAddressSuggestionSelect($event, 'address')"
            @focusout="onAddressFocusOut"
          >
            <template #trailing>
              <UButton
                v-if="contact.address || addressMissingStreet"
                color="neutral"
                variant="ghost"
                icon="i-lucide-x"
                size="xs"
                :aria-label="$t('common.clear')"
                @click.stop="clearAddress"
              />
            </template>
          </UInputMenu>
          <!-- Only with the hint: a slot alone makes the field render its
               error line. -->
          <template v-if="addressMissingStreet" #error="{ error }">
            <span class="inline-flex items-start gap-1">
              <UIcon
                name="i-lucide-circle-alert"
                class="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              {{ error }}
            </span>
          </template>
        </UFormField>
        <!-- Announces the hint while focus stays in the street field. -->
        <p class="sr-only" aria-live="polite">
          {{
            addressMissingStreet
              ? $t("checkout.data.addressMissingStreetHint")
              : ""
          }}
        </p>

        <UFormField
          :label="$t('common.zipCode')"
          :required="isRequired('zipCode')"
        >
          <UInput
            v-model="contact.zipCode"
            type="text"
            autocomplete="postal-code"
            leading-icon="i-lucide-mailbox"
            class="w-full"
            :ui="{
              trailing: 'pe-1',
            }"
          >
            <template #trailing>
              <UButton
                v-if="contact.zipCode?.trim()"
                color="neutral"
                variant="ghost"
                icon="i-lucide-x"
                size="xs"
                :aria-label="$t('common.clear')"
                @click.stop="contact.zipCode = ''"
              />
            </template>
          </UInput>
        </UFormField>
        <UFormField :label="$t('common.city')" :required="isRequired('city')">
          <UInputMenu
            v-model:open="isCityMenuOpen"
            v-model:search-term="cityLookupQuery"
            :model-value="contact.city"
            :items="addressSuggestions"
            icon="i-lucide-building"
            label-key="label"
            class="w-full"
            :loading="isAddressLookupLoading"
            ignore-filter
            :ui="{
              trailing: 'pe-1',
            }"
            @update:model-value="onAddressSuggestionSelect($event, 'city')"
            @blur="
              () => {
                isCityMenuOpen = false;
                if (!selectedAddressSuggestion || cityLookupQuery)
                  contact.city = cityLookupQuery;
              }
            "
          >
            <template #trailing>
              <UButton
                v-if="contact.city"
                color="neutral"
                variant="ghost"
                icon="i-lucide-x"
                size="xs"
                :aria-label="$t('common.clear')"
                @click.stop="
                  () => {
                    contact.city = '';
                    cityLookupQuery = '';
                    selectedAddressSuggestion = null;
                    addressSuggestions = [];
                    isCityMenuOpen = false;
                  }
                "
              />
            </template>
          </UInputMenu>
        </UFormField>

        <UCheckbox v-model="isBusiness" class="sm:col-span-2">
          <template #label>
            <span class="inline-flex items-center gap-1">
              {{ $t("checkout.data.businessBookingLabel") }}
              <!-- The explanation sits in the tooltip; a click on the icon
                   does not toggle the checkbox. Three sentences long, it
                   wraps instead of being cut off on small screens. -->
              <UTooltip
                :text="$t('checkout.data.businessBookingHint')"
                :ui="{
                  content: 'h-auto max-w-xs items-start py-1.5',
                  text: 'whitespace-normal',
                }"
              >
                <span
                  tabindex="0"
                  role="img"
                  :aria-label="$t('checkout.data.businessBookingHint')"
                  class="inline-flex cursor-help text-gray-500 dark:text-gray-400"
                  @click.prevent
                >
                  <UIcon name="i-lucide-circle-help" class="w-4 h-4" />
                </span>
              </UTooltip>
            </span>
          </template>
        </UCheckbox>
      </div>
    </UCard>

    <UCard variant="soft" class="rounded-lg">
      <UFormField
        :label="$t('checkout.data.commentLabel')"
        :required="commentRequired"
      >
        <UTextarea
          v-model="comment"
          :rows="4"
          autoresize
          :placeholder="$t('checkout.data.commentPlaceholder')"
          :required="commentRequired"
          class="w-full"
        />
        <p
          v-if="commentRequired"
          class="mt-1 text-xs text-red-600 dark:text-red-400"
        >
          {{ $t("checkout.data.commentRequiredHint") }}
        </p>
      </UFormField>
    </UCard>

    <UCard
      v-if="attachments.length > 0"
      variant="soft"
      class="rounded-md"
      :ui="{
        header: 'px-3 py-2 sm:px-4 sm:py-2.5',
        body: 'px-3 py-2 sm:px-4 sm:py-3',
      }"
    >
      <template #header>
        <div class="space-y-0">
          <h3 class="text-sm font-semibold text-gray-900 dark:text-white">
            {{ $t("checkout.data.documentsTitle") }}
          </h3>
          <p
            v-if="requiredAttachmentCount > 0"
            class="text-[11px] text-amber-700 dark:text-amber-400"
          >
            {{
              $t("checkout.data.requiredAttachmentsHint", {
                count: requiredAttachmentCount,
              })
            }}
          </p>
        </div>
      </template>

      <ul class="space-y-1">
        <li
          v-for="att in attachments"
          :key="att.id"
          class="rounded-md border border-gray-200 dark:border-gray-700 p-2 bg-white/60 dark:bg-gray-900/40"
        >
          <div
            class="flex flex-col gap-0.5 sm:flex-row sm:items-start sm:justify-between sm:gap-2"
          >
            <div class="min-w-0 flex-1">
              <p
                class="text-sm font-medium leading-tight text-gray-900 dark:text-white"
              >
                {{ att.title }}
              </p>
              <p class="text-[11px] text-gray-500 dark:text-gray-400">
                {{ attachmentTypeLabel(att.type) }}
              </p>
              <span
                v-if="att.required"
                class="inline-flex mt-0.5 text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300"
              >
                {{ $t("checkout.data.requiredConfirmationBadge") }}
              </span>
              <p
                v-if="att.caption"
                class="text-[11px] text-gray-600 dark:text-gray-300 mt-0.5"
              >
                {{ att.caption }}
              </p>
            </div>
            <UButton
              v-if="att.url"
              variant="soft"
              color="primary"
              size="xs"
              icon="i-lucide-external-link"
              class="shrink-0 self-start"
              :href="att.url"
              target="_blank"
              rel="noopener noreferrer"
            >
              {{ $t("checkout.data.openDocument") }}
            </UButton>
          </div>

          <div
            v-if="att.required"
            class="mt-1.5 pt-1.5 border-t border-gray-200 dark:border-gray-700"
          >
            <UCheckbox
              :model-value="!!attachmentAccepted[att.id]"
              :label="
                $t('checkout.data.attachmentConfirm', {
                  title: att.title,
                })
              "
              @update:model-value="setAttachmentChecked(att.id, $event)"
            />
          </div>
        </li>
      </ul>
    </UCard>

    <!-- Directly below „Hinweise und Dokumente“: the proofs of the
         checkout. -->
    <slot name="after-documents" />
  </div>
</template>
