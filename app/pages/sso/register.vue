<script setup>
import {useAuthStore} from "~~/stores/auth.js";
import { useLegalAcceptance } from "~/composables/useLegalAcceptance.js";
import { useReturnTarget } from "~/composables/auth/useReturnTarget";
import { addressBlacklistedRefusalOf } from "~/utils/checkoutErrors.js";
import { isEmailNotVerified } from "~/utils/ssoRefusals.js";
import CheckoutAddressBlacklistedAlert from "~/components/checkout/CheckoutAddressBlacklistedAlert.vue";

definePageMeta({ layout: "default" });

const { t } = useI18n();
usePageTitle(() => t("meta.pages.ssoRegister"));
const notification = useNotification();
const loading = ref(false);
const authStore = useAuthStore();
const pendingRedirect = useCookie("kc-pending-redirect");
const { follow: followReturnTarget } = useReturnTarget();
// The instance's mail address of a refusal on the blacklist,
// empty without one; null without a refusal.
const blacklistedMailAddress = ref(null);
// An account has the e-mail, which the identity provider did not confirm:
// no account is created, the person confirms it first (tickets#1479).
const emailNotVerified = ref(false);

const {
  documents: legalDocuments,
  accepted: legalAccepted,
  allAccepted: legalAllAccepted,
  buildPayload: buildLegalAcceptance,
} = useLegalAcceptance();

const handleRegister = async () => {
  if (legalDocuments.value.length && !legalAllAccepted.value) {
    notification.error(t("register.legal.required"));
    return;
  }

  loading.value = true;
  try {
    const legalAcceptance = buildLegalAcceptance();
    const response = await $fetch("/api/auth/sso/register", {
      method: "POST",
      ...(legalAcceptance ? { body: { legalAcceptance } } : {}),
    });

    if (response.success) {
      authStore.user = response.data.user;
      authStore.permissions = response.data.permissions;
      authStore.tokenValid = true;
      authStore.authChecked = true;

      notification.success(t("notifications.registerSuccess.message"));
      const redirect = pendingRedirect.value || "/";
      pendingRedirect.value = null;
      await followReturnTarget(redirect);
    }
  } catch (err) {
    blacklistedMailAddress.value = addressBlacklistedRefusalOf(err);
    if (blacklistedMailAddress.value !== null) return;
    emailNotVerified.value = isEmailNotVerified(err);
    if (emailNotVerified.value) return;
    notification.error(t("notifications.registerError.message"));
  } finally {
    loading.value = false;
  }
};
</script>

<template>
  <PageBackground>
    <div class="flex items-center justify-center p-6 w-full">
      <UCard variant="soft" class="w-full max-w-md rounded-xl auth-card">
        <template #header>
          <h2 class="text-2xl font-semibold text-center">
            {{ t("sso.register.title") }}
          </h2>
        </template>

        <div class="flex flex-col items-center text-center gap-4 py-4">
          <div
              class="w-14 h-14 rounded-full bg-primary-100 dark:bg-primary-900 flex items-center justify-center"
          >
            <UIcon
                name="i-lucide-user-plus"
                class="text-primary-500 text-2xl"
            />
          </div>
          <p class="text-gray-600 dark:text-gray-400 text-sm">
            {{ t("sso.register.description") }}
          </p>
        </div>

        <CheckoutAddressBlacklistedAlert
          v-if="blacklistedMailAddress !== null"
          :mail-address="blacklistedMailAddress"
          registration
        />

        <UAlert
          v-else-if="emailNotVerified"
          color="error"
          variant="subtle"
          :title="t('login.ssoError.emailNotVerifiedTitle')"
          :description="t('login.ssoError.emailNotVerified')"
        />

        <div
          v-else-if="legalDocuments.length"
          class="flex flex-col gap-2 pb-2"
        >
          <UCheckbox
            v-for="doc in legalDocuments"
            :key="doc.key"
            v-model="legalAccepted[doc.key]"
            required
          >
            <template #label>
              <span>
                {{ t("register.legal.acceptPrefix") }}
                <a
                  :href="doc.url"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="text-primary-500 hover:underline"
                >
                  {{ t(`register.legal.${doc.key}`) }}
                </a>
              </span>
            </template>
          </UCheckbox>
        </div>

        <template #footer>
          <div class="flex justify-between">
            <UButton variant="outline" to="/login">
              {{ t("common.back") }}
            </UButton>
            <UButton
                v-if="blacklistedMailAddress === null && !emailNotVerified"
                color="primary"
                :loading="loading"
                @click="handleRegister"
            >
              {{ t("common.register") }}
            </UButton>
          </div>
        </template>
      </UCard>
    </div>
  </PageBackground>
</template>