import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, defineStore, setActivePinia } from "pinia";

// „Jetzt bezahlen“ loads the bookings anew after a refusal or the return
// from the provider's page (ECCdigital/tickets#1719). A failed load must keep
// what the page shows.

const answer = { data: null, error: null };

globalThis.defineStore = defineStore;
globalThis.useApiClient = () => ({ get: vi.fn(async () => answer) });

const { useBookingStore } = await import("~~/stores/bookings.js");

describe("refreshBookings", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("takes the bookings as the backend has them now", async () => {
    const store = useBookingStore();
    store.bookings = [{ id: "B-1", status: "payment_due" }];
    answer.data = [{ id: "B-1", status: "confirmed" }];
    answer.error = null;

    const result = await store.refreshBookings();

    expect(result.error).toBeNull();
    expect(store.bookings).toEqual([{ id: "B-1", status: "confirmed" }]);
    expect(store.initialized).toBe(true);
  });

  it("keeps the loaded bookings when the request fails", async () => {
    const store = useBookingStore();
    store.bookings = [{ id: "B-1", status: "payment_due" }];
    store.initialized = true;
    answer.data = null;
    answer.error = { statusCode: 502 };

    const result = await store.refreshBookings();

    expect(result.error).toEqual({ statusCode: 502 });
    expect(result.data).toEqual([{ id: "B-1", status: "payment_due" }]);
    expect(store.bookings).toEqual([{ id: "B-1", status: "payment_due" }]);
  });
});
