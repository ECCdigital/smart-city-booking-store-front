<template>
  <div class="w-full">
    <PageHeader :title="$t('account.activities')" class="mb-3 md:mb-0" />

    <div
      class="w-full my-2 mb-5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-6"
    >
      <QuickAccessCard
        v-if="instanceStore.usesDigitalKeys"
        icon="i-lucide-key-round"
        :title="$t('account.digitalKeys')"
        :description="$t('account.digitalKeysDescription')"
        to="/mobile-key"
      />

      <QuickAccessCard
        icon="i-lucide-book-heart"
        :title="$t('account.favoritesTitle')"
        :description="$t('account.quickBookDescription')"
        to="/account/favorites"
      />

      <QuickAccessCard
        icon="i-lucide-file-text"
        :title="$t('navigation.invoices')"
        :description="$t('account.invoicesShortDescription')"
        to="/account/invoices"
      />
    </div>

    <MissingProofsBanner :bookings="bookings" class="mb-4" />

    <div class="md:flex justify-between items-center w-full mb-3 md:mb-4">
      <h2 class="mt-5 text-xl font-bold">
        {{ $t("meta.pages.accountBookings") }}
      </h2>
      <!-- Search and filter only once there is something to narrow. -->
      <BookingSearchFilterArea
        v-if="bookings.length"
        class="mt-3 md:mt-0"
        :bookings="bookings"
        @update:bookings="setFilteredBookings"
      />
    </div>

    <!-- Only the first load: a refresh keeps the cards, and with them a
         cancellation dialog that is still showing its outcome. -->
    <BookingsSkeleton v-if="pending && !enrichedBookings" :skeleton-count="9" />
    <BookingSection
      v-else-if="filteredBookings?.length"
      :bookings="filteredBookings"
    />
    <ListEmptyState
      v-else-if="bookings.length"
      icon="i-lucide-filter-x"
      :description="$t('booking.noMatches')"
    />
    <ListEmptyState
      v-else
      icon="i-lucide-calendar-x"
      :title="$t('booking.emptyTitle')"
      :description="$t('booking.emptyDescription')"
    >
      <UButton
        :label="$t('common.browseOffers')"
        icon="i-lucide-search"
        :to="tenantTo('/search')"
      />
    </ListEmptyState>
  </div>
</template>
<script setup>
import BookingSection from "~/components/user/BookingSection.vue";
import { useBookingStore } from "~~/stores/bookings.js";
import BookingsSkeleton from "~/components/user/bookings/BookingsSkeleton.vue";
import ListEmptyState from "~/components/user/ListEmptyState.vue";
import BookingSearchFilterArea from "~/components/user/bookings/BookingSearchFilterArea.vue";
import { useEvents } from "~/composables/api/useEvents.js";
import { enrichBookingsWithEventDateTimes } from "~/utils/bookingEventTimes.js";
import { computed } from "vue";
import QuickAccessCard from "~/components/user/bookings/QuickAccessCard.vue";
import { useInstanceStore } from "~~/stores/instance.js";
import MissingProofsBanner from "~/components/user/proofs/MissingProofsBanner.vue";

definePageMeta({
  layout: "panel",
  navigation: "user",
  requiresAuth: true,
});

const { t } = useI18n();
usePageTitle(() => t("meta.pages.accountBookings"));

const { tenantTo } = useTenantRoute();
const bookingsStore = useBookingStore();
const instanceStore = useInstanceStore();
const { fetchEventById } = useEvents();

const { data: enrichedBookings, pending } = useAsyncData(
  "bookings",
  async () => {
    await bookingsStore.fetchBookings();
    return await enrichBookingsWithEventDateTimes(
      bookingsStore.getBookings,
      fetchEventById,
    );
  },
);

// Derived from the async data, not copied out of the store: a `ref` of the
// store array plus watchers never updates during SSR (watchers do not run on
// the server), so the server rendered the empty state while the client
// rendered the cards. Vue keeps the server's classes on such a mismatched
// node, which left the card grid inside a stale empty-state/skeleton wrapper.
const bookings = computed(() => enrichedBookings.value ?? []);

const sortedBookings = computed(() =>
  [...bookings.value].sort((a, b) => b.timeCreated - a.timeCreated),
);

// `null` while no search/filter has narrowed the list.
const searchedBookings = ref(null);
const filteredBookings = computed(
  () => searchedBookings.value ?? sortedBookings.value,
);

function setFilteredBookings(newBookings) {
  searchedBookings.value = newBookings.map((b) => ({ ...b }));
}

//    toDo - bisher nur IFBS! Später noch für weitere Access Points erweitern
/*
const activeBookingsWithLocking = computed(() => {
  const withLockerInfo = sortedBookings.value.filter(
    (booking) =>
      booking.lockerInfo.length > 0 &&
      booking.lockerInfo.some((info) => info.lockerSystem === "ifbs"),
  );

  const currentTime = new Date().getTime();
  const twoHoursMs = 2 * 60 * 60 * 1000;

  return withLockerInfo.filter(
    (b) =>
      b.timeBegin - twoHoursMs < currentTime &&
      b.timeEnd + twoHoursMs > currentTime &&
      b.isRejected === false,
  );
})
 */
</script>

<style scoped></style>
