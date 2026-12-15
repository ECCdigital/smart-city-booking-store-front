<template>
  <CancellationNotice
    v-if="!requested"
    ref="notice"
    :title="$t('booking.cancellationRequest.invalidLinkTitle')"
    :text="$t('booking.cancellationRequest.invalidLinkText')"
  >
    <div class="flex flex-wrap gap-3">
      <UButton
        color="primary"
        icon="i-lucide-mail"
        :loading="sending"
        @click="requestLink"
      >
        {{ $t("booking.cancellationRequest.newLink.action") }}
      </UButton>
      <UButton
        color="primary"
        variant="soft"
        :to="isLoggedIn ? BOOKINGS_PATH : loginPath"
      >
        {{
          isLoggedIn
            ? $t("booking.cancellationRequest.toBookings")
            : $t("booking.cancellationRequest.login")
        }}
      </UButton>
    </div>
    <p
      v-if="failure"
      role="alert"
      class="mt-4 text-sm font-medium leading-6 text-red-900 dark:text-red-100"
    >
      {{ failure }}
    </p>
  </CancellationNotice>

  <CancellationNotice
    v-else
    ref="notice"
    tone="info"
    :title="$t('booking.cancellationRequest.newLink.sentTitle')"
    :text="$t('booking.cancellationRequest.newLink.sentText')"
  />
</template>

<script setup>
import CancellationNotice from "~/components/cancellation/CancellationNotice.vue";
import { useBookings } from "~/composables/api/useBookings.js";
import { useRateLimitNotice } from "~/composables/auth/useRateLimitNotice";
import { rateLimitWait } from "~~/shared/utils/retryAfter";
import { useAuthStore } from "~~/stores/auth.js";

/**
 * The cancellation page for a link without a token, as in mails from before
 * the signed link, and for one that does not count: it offers a new one, sent
 * to the address of the booking. Nobody learns here whether there is such a
 * booking, so what follows reads the same for every number.
 */

const BOOKINGS_PATH = "/account/bookings";
const loginPath = `/login?redirect=${encodeURIComponent(BOOKINGS_PATH)}`;

const props = defineProps({
  tenantId: {
    type: String,
    required: true,
  },
  bookingId: {
    type: String,
    required: true,
  },
});

const { t } = useI18n();
const authStore = useAuthStore();
const isLoggedIn = computed(() => authStore.isLoggedIn);
const { requestCancellationLink } = useBookings();
const { waitMessage } = useRateLimitNotice();

const sending = ref(false);
const requested = ref(false);
/** Why the request did not get through. */
const failure = ref("");

const notice = useTemplateRef("notice");
const focus = () => notice.value?.focus();
defineExpose({ focus });

async function requestLink() {
  if (sending.value) return;
  sending.value = true;
  failure.value = "";
  try {
    await requestCancellationLink(props.tenantId, props.bookingId);
    requested.value = true;
    await nextTick();
    focus();
  } catch (error) {
    const wait = rateLimitWait(error);
    failure.value = wait
      ? `${t("rateLimit.title")}. ${waitMessage(wait.seconds)}`
      : t("booking.cancellationRequest.newLink.failed");
  } finally {
    sending.value = false;
  }
}
</script>
