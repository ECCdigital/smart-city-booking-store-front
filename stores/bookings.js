import { useBookings } from "~/composables/api/useBookings.js";

export const useBookingStore = defineStore("booking", {
  state: () => ({
    initialized: false,
    bookings: [],
  }),
  getters: {
    getBookings: (state) => state.bookings,
    getBookingById: (state) => (id) => state.bookings.find((b) => b.id === id),
    getBookingsByBookableId: (state) => (bookableId) =>
      state.bookings.filter((b) => b.bookableId === bookableId),
  },
  actions: {
    /**
     * Takes the state of a booking's customer uploads as an upload route
     * answers it, so the pages show it without loading every booking again.
     */
    setCustomerUploadState(bookingId, customerUploadState) {
      const booking = this.bookings.find((b) => b.id === bookingId);
      if (booking && customerUploadState) {
        booking.customerUploadState = customerUploadState;
      }
    },
    /**
     * Loads the bookings anew, as the backend has them now. A failed request
     * keeps the bookings loaded, so the page does not lose what it shows,
     * and answers the error.
     * @returns {Promise<{ data: object[], error: unknown }>}
     */
    async refreshBookings() {
      const { data, error } = await useApiClient().get(`/api/bookings/`);
      if (error || !Array.isArray(data)) {
        return { data: this.bookings, error: error ?? new Error("No bookings") };
      }
      this.bookings = data;
      this.initialized = true;
      return { data: this.bookings, error: null };
    },
    async fetchBookings({ force = false } = {}) {
      if (this.initialized && !force) return this.bookings;
      const { fetchBookings } = useBookings();
      try {
        this.bookings = await fetchBookings();
        this.initialized = true;
        return this.bookings;
      } catch {
        this.bookings = [];
      }
    },
  },
});
