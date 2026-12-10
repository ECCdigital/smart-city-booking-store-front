<template>
  <!-- still loading -->
  <template v-if="loading">
    <USkeleton
      v-for="i in SKELETON_CARDS"
      :key="i"
      class="h-64 w-full rounded-lg"
    />
  </template>

  <!-- the fetch failed, which is not the same as having nothing -->
  <UCard v-else-if="error">
    <div class="flex flex-col items-center justify-center py-10 text-center">
      <UIcon
        name="i-lucide-cloud-alert"
        class="w-12 h-12 text-error mb-3"
      />
      <p class="text-sm text-neutral-500">
        {{ $t("mobileKey.loadFailed") }}
      </p>
      <p class="text-xs text-neutral-400 mt-1">{{ error }}</p>
    </div>
  </UCard>

  <!-- no bookings available -->
  <ListEmptyState
    v-else-if="bookings.length === 0"
    icon="i-lucide-key-round"
    :title="$t('mobileKey.emptyTitle')"
    :description="$t('mobileKey.emptyDescription')"
  >
    <div class="flex flex-wrap justify-center gap-3">
      <UButton
        :label="$t('common.browseOffers')"
        icon="i-lucide-search"
        :to="tenantTo('/search')"
      />
      <UButton
        :label="$t('mobileKey.contactsDialog.open')"
        icon="i-lucide-life-buoy"
        color="neutral"
        variant="outline"
        aria-haspopup="dialog"
        @click="contactsOpen = true"
      />
    </div>
    <MobileKeyContactsDialog v-model:open="contactsOpen" />
  </ListEmptyState>

  <!-- else: the cards come, go and move with the shared list transition -->
  <TransitionGroup v-else name="card-list" tag="div" class="space-y-3">
    <UCard v-for="booking in bookings" :key="booking.id">
      <template #header>
        <!-- Status -->
        <div class="flex justify-end">
          <div
            v-if="bookingStatus(booking)"
            class="flex px-3 py-1 rounded-full text-xs font-medium w-max"
            :class="bookingStatus(booking).color"
          >
            <UIcon
              :name="bookingStatus(booking).icon"
              class="w-4 h-4 mr-1 mt-0.5"
            />
            {{ bookingStatus(booking).label }}
          </div>
        </div>
        <!-- Title and Tenant -->
        <div class="flex gap-3 items-center">
          <div
            class="flex items-center justify-center w-10 h-10 rounded-full bg-primary/10"
          >
            <UIcon name="i-lucide-key" class="w-5 h-5 text-primary font-bold" />
          </div>

          <div class="basis-6/7">
            <h2
              class="font-semibold line-clamp-2"
              :class="booking.leadBookable?.title.length > 40 ? '' : 'text-lg'"
            >
              {{ booking.leadBookable?.title || $t("booking.unknownBookable") }}
            </h2>
            <p class="text-sm text-neutral-500">
              #{{ booking.id }} &middot; {{ $t("tenants.tenant") }}:
              {{ getBookingTenant(booking)?.name || $t("account.unknownTenant") }}
            </p>
          </div>
        </div>

        <!-- Time and Address -->
        <div class="mt-5 flex flex-col lg:flex-row gap-3 lg:gap-5">
          <div class="lg:basis-auto flex flex-col sm:flex-row gap-3 lg:gap-5">
            <div
              class="basis-full sm:basis-1/2 lg:basis-auto flex items-center order-1"
            >
              <UIcon
                name="i-lucide-calendar"
                class="basis-1/10 sm:basis-auto w-4 h-4 m-0.5 mr-2"
              />
              <p class="text-sm text-neutral-500 whitespace-nowrap">
                {{ getTimeRange(booking.timeBegin, booking.timeEnd) }}
              </p>
            </div>
            <div class="w-full flex items-center order-2 lg:order-3">
              <UIcon
                name="i-lucide-map-pin-house"
                class="basis-1/10 sm:basis-auto w-4 h-4 m-0.5 mr-2"
              />
              <p class="text-sm text-neutral-500 lg:whitespace-nowrap">
                {{
                  booking.leadBookable.location.display_address ||
                  $t("mobileKey.noAddress")
                }}
              </p>
            </div>
            <div
              v-if="booking.accessPoints.some((ap) => ap.type === 'door')"
              class="basis-full sm:basis-1/2 lg:basis-auto flex items-center order-3 lg:order-4"
            >
              <UIcon
                name="i-lucide-door-closed"
                class="basis-1/10 sm:basis-auto w-4 h-4 m-0.5 mr-2"
              />
              <p class="text-sm text-neutral-500 whitespace-nowrap">
                {{
                  $t(
                    "mobileKey.doorCount",
                    booking.accessPoints.filter((ap) => ap.type === "door")
                      .length,
                  )
                }}
              </p>
            </div>
          </div>
        </div>
      </template>

      <AccessPointListRow
        v-for="(accessPoint, i) in booking.accessPoints"
        :key="accessPoint.id"
        :access-point="accessPoint"
        :booking="booking"
        :show-separator="i < booking.accessPoints.length - 1"
      />
    </UCard>
  </TransitionGroup>
</template>
<script setup>
import { useFormatting } from "~/composables/utils/useFormatting.js";
import { useAccessNow } from "~/composables/useAccessClock.js";
import AccessPointListRow from "~/components/mobileKey/AccessPointListRow.vue";
import ListEmptyState from "~/components/user/ListEmptyState.vue";
import MobileKeyContactsDialog from "~/components/mobileKey/MobileKeyContactsDialog.vue";
import {
  ACCESS_WINDOW_STATES,
  bookingWindowState,
} from "~/utils/accessWindow.js";

const { t } = useI18n();
const { tenantTo } = useTenantRoute();

/** The contacts dialog of the empty state, for a person without any key. */
const contactsOpen = ref(false);


defineProps({
  bookings: {
    type: Array,
    required: true,
  },
  /**
   * Whether the bookings are still on their way. It travels as a prop rather
   * than being decided here, because the fetch happens in the page - but the
   * empty state lives in this template, and the two are answers to the same
   * question. Split across two files, one could say "loading" while the other
   * said "nothing there", which is how "Keine Schlüssel gefunden" came to be
   * the first thing the page said on every visit.
   */
  loading: {
    type: Boolean,
    default: false,
  },
  /** A fetch that failed, so that it can say so instead of passing for empty. */
  error: {
    type: String,
    default: "",
  },
});

/**
 * Enough to read as a list rather than as one thing, and few enough that they
 * do not promise a longer list than usually arrives.
 */
const SKELETON_CARDS = 2;

const { getBookingTenant } = useTenant();
const { formatDate, formatDay, formatTime } = useFormatting();
const now = useAccessNow();

/**
 * The badge on a booking, in as many words as a badge holds. The full
 * sentences for the same reasons live in `de.json`
 * (`mobileKey.blocking_reasons`) and belong to the error screen; a badge with
 * a whole sentence in it is not an option, so the two stay apart and they keep
 * their own short keys under `mobileKey.blockingBadges`.
 */
const blockingReasonLabels = computed(() =>
  Object.freeze({
    rejected: t("mobileKey.blockingBadges.rejected"),
    not_committed: t("mobileKey.blockingBadges.not_committed"),
    payment_required: t("mobileKey.blockingBadges.payment_required"),
    authorization_revoked: t("mobileKey.blockingBadges.authorization_revoked"),
    outside_access_window: t("mobileKey.blockingBadges.outside_access_window"),
    not_provisioned: t("mobileKey.blockingBadges.not_provisioned"),
    no_remote_access: t("mobileKey.blockingBadges.no_remote_access"),
    evidence_missing: t("mobileKey.blockingBadges.evidence_missing"),
    evidence_invalid: t("mobileKey.blockingBadges.evidence_invalid"),
    evidence_rule_unavailable: t("mobileKey.blockingBadges.evidence_rule_unavailable"),
  }),
);

/**
 * Kommend / Aktiv / Vergangen come from the booking envelope in the
 * eligibility (`accessWindow`, backend 4.3), read against the page's clock -
 * the same fact the backend's own "active" filter uses, so the badge flips at
 * the boundary without a reload, and the card stays where it is until the
 * next load. A booking without an envelope gets no time badge: its raw times
 * are not a window, and nothing is invented from them - a blocking reason is
 * still named, and without one the badge is `null` and stays away.
 */
const bookingStatus = (booking) => {
  const eligibility = booking.accessEligibility;
  const windowState = bookingWindowState(booking, now.value);

  if (windowState === ACCESS_WINDOW_STATES.BEFORE) {
    return {
      label: t("mobileKey.upcoming"),
      color: "bg-yellow-100 text-yellow-800",
      icon: "i-lucide-clock",
    };
  }

  if (windowState === ACCESS_WINDOW_STATES.AFTER) {
    return {
      label: t("mobileKey.past"),
      color: "bg-gray-100 text-gray-800",
      icon: "i-lucide-clock",
    };
  }

  if (
    eligibility &&
    !eligibility.canOperate &&
    eligibility.primaryBlockingReason &&
    eligibility.primaryBlockingReason !== "outside_access_window"
  ) {
    return {
      label:
        blockingReasonLabels.value[eligibility.primaryBlockingReason] ||
        t("mobileKey.unavailable"),
      color: "bg-orange-100 text-orange-800",
      icon: "i-lucide-lock",
    };
  }

  if (windowState !== ACCESS_WINDOW_STATES.DURING) {
    return null;
  }

  return {
    label: t("mobileKey.activeBadge"),
    color: "bg-green-100 text-green-800",
    icon: "i-lucide-check",
  };
};

function getTimeRange(startTimestamp, endTimestamp) {
  const begin = new Date(startTimestamp);
  const end = new Date(endTimestamp);
  const sameDay =
    begin.getFullYear() === end.getFullYear() &&
    begin.getMonth() === end.getMonth() &&
    begin.getDate() === end.getDate();

  if (sameDay) {
    return `${formatDay(begin)}, ${formatTime(begin)}-${formatTime(end)}`;
  }

  return `${formatDate(begin)} - ${formatDate(end)}`;
}
</script>
<style scoped></style>
