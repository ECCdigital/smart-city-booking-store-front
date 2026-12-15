<template>
  <!-- On a phone the actions sit tight against each other so the language and
       colour mode buttons still fit on the same line. -->
  <div class="flex items-center gap-0 sm:gap-3">
    <template v-if="!isAuthenticated">
      <UButton
        :label="isGreaterThanSm ? t('common.login') : ' '"
        :icon="isGreaterThanSm ? '' : 'i-lucide-log-in'"
        :aria-label="isGreaterThanSm ? undefined : t('common.login')"
        variant="ghost"
        class="block px-1 sm:px-2"
        style="color: var(--ui-header-contrast)"
        :to="loginTo"
      />
      <UButton
        v-if="isGreaterThanSm"
        :label="t('common.register')"
        class="hidden sm:block px-4 bg-(--ui-header-button) text-(--ui-header-button-contrast)"
        :to="registerTo"
      />
    </template>
    <div v-else class="flex sm:gap-3">
      <BookingsDropdown />
      <UserDropdown />
    </div>
  </div>
</template>

<script setup>
import UserDropdown from "~/components/UserDropdown.vue";
import { useBreakpointCheck } from "~/composables/utils/useBreakpointCheck";
import { signInTargetOf } from "~/utils/addressKey.js";
import { useAuthStore } from "~~/stores/auth.js";
import BookingsDropdown from "~/components/BookingsDropdown.vue";

const { t } = useI18n();

const { isGreaterThanSm } = useBreakpointCheck();
const authStore = useAuthStore();
const route = useRoute();
const isAuthenticated = computed(() => authStore.isLoggedIn);

const returnTarget = computed(() => encodeURIComponent(signInTargetOf(route)));
const loginTo = computed(() => `/login?redirect=${returnTarget.value}`);
const registerTo = computed(() => `/register?redirect=${returnTarget.value}`);
</script>
