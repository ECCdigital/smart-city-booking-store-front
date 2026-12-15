import * as Vue from "vue";
import { beforeEach, describe, expect, it, vi } from "vitest";

// „Stornierung bestätigen“ from the preview over the click to what came of it
// (ECCdigital/tickets#1710, #1714): the composable runs with its own code, the
// BFF calls are stand-ins.

const getCancellationConfirmation = vi.fn();
const confirmCancellation = vi.fn();

vi.mock("~/composables/api/useBookings.js", () => ({
  useBookings: () => ({ getCancellationConfirmation, confirmCancellation }),
}));
vi.stubGlobal("ref", Vue.ref);
vi.stubGlobal("computed", Vue.computed);
/** Nuxt's, as far as the composable uses it. */
vi.stubGlobal("useAsyncData", (_, load) => {
  const data = Vue.ref(null);
  const pending = Vue.ref(false);
  const refresh = async () => {
    pending.value = true;
    data.value = await load();
    pending.value = false;
  };
  return Object.assign(refresh(), { data, pending, refresh });
});

const { useCancellationConfirmation } = await import(
  "~/composables/useCancellationConfirmation.js"
);

const entryOf = (id, blockedReason = null) => ({
  id,
  tenantId: "stadthalle",
  title: "Großer Saal",
  timeBegin: 1782032400000,
  timeEnd: 1782046800000,
  status: "confirmed",
  paid: false,
  cancellable: blockedReason === null,
  blockedReason,
  refundPreview: null,
});
const previewOf = (...bookings) => ({
  tenantName: "Stadt Musterhausen",
  paid: false,
  cancellable: bookings.some(({ cancellable }) => cancellable),
  bookings,
});
const answerOf = (...entries) => ({
  bookings: entries.map(([id, outcome, blockedReason = null]) => ({
    ...entryOf(id),
    outcome,
    blockedReason,
  })),
});
const refusalOf = (statusCode, code) => ({
  statusCode,
  data: { data: { code } },
});
const idsOf = (bookings) => bookings.map(({ id }) => id);

async function open(...bookings) {
  getCancellationConfirmation.mockResolvedValueOnce(previewOf(...bookings));
  const flow = useCancellationConfirmation({
    tenantID: Vue.ref("stadthalle"),
    bookingID: Vue.ref("B-1"),
    hookId: Vue.ref("hook-1"),
  });
  await flow.loaded;
  return flow;
}

beforeEach(() => {
  getCancellationConfirmation.mockReset();
  confirmCancellation.mockReset();
});

describe("after a refused confirmation", () => {
  it("offers the button again where the booking can still be cancelled", async () => {
    const flow = await open(entryOf("B-1"));
    confirmCancellation.mockRejectedValueOnce(
      refusalOf(409, "invalid_transition"),
    );
    getCancellationConfirmation.mockResolvedValueOnce(
      previewOf(entryOf("B-1")),
    );

    expect(await flow.confirm()).toBe(true);

    expect(flow.state.value).toBe("ready");
    expect(flow.changed.value).toBe(true);

    confirmCancellation.mockResolvedValueOnce(answerOf(["B-1", "cancelled"]));
    await flow.confirm();
    expect(flow.state.value).toBe("done");
  });

  it("stays blocked with the reason the preview names by now", async () => {
    const flow = await open(entryOf("B-1"));
    confirmCancellation.mockRejectedValueOnce(
      refusalOf(409, "invalid_transition"),
    );
    getCancellationConfirmation.mockResolvedValueOnce(
      previewOf(entryOf("B-1", "cancelled")),
    );

    await flow.confirm();

    expect(flow.state.value).toBe("blocked");
    expect(flow.blockedReason.value).toBe("cancelled");
    expect(flow.changed.value).toBe(false);
  });

  it("stays blocked where the preview does not load again", async () => {
    const flow = await open(entryOf("B-1"));
    confirmCancellation.mockRejectedValueOnce(refusalOf(409, "booking_ended"));
    getCancellationConfirmation.mockRejectedValueOnce({ statusCode: 502 });

    await flow.confirm();

    expect(flow.state.value).toBe("blocked");
    expect(flow.blockedReason.value).toBe("ended");
  });

  it("takes a request replaced meanwhile for a link that no longer counts", async () => {
    const flow = await open(entryOf("B-1"));
    confirmCancellation.mockRejectedValueOnce(
      refusalOf(409, "cancellation_request_changed"),
    );

    await flow.confirm();

    expect(flow.state.value).toBe("invalidLink");
    expect(getCancellationConfirmation).toHaveBeenCalledTimes(1);
  });

  it("offers what is left of a series that changed", async () => {
    const flow = await open(entryOf("B-1"), entryOf("B-2"));
    confirmCancellation.mockRejectedValueOnce(
      refusalOf(409, "cancellation_request_changed"),
    );
    getCancellationConfirmation.mockResolvedValueOnce(
      previewOf(entryOf("B-1", "replaced"), entryOf("B-2")),
    );

    await flow.confirm();

    expect(flow.state.value).toBe("ready");
    expect(flow.changed.value).toBe(true);
  });
});

describe("after the confirmation of a series", () => {
  it("counts only the dates this click cancelled, as after a second try", async () => {
    const flow = await open(entryOf("B-1"), entryOf("B-2"));
    confirmCancellation.mockResolvedValueOnce(
      answerOf(["B-1", "cancelled"], ["B-2", "failed"]),
    );
    getCancellationConfirmation.mockResolvedValueOnce(
      previewOf(entryOf("B-1", "cancelled"), entryOf("B-2")),
    );
    await flow.confirm();
    expect(flow.partial.value).toBe(true);
    expect(flow.state.value).toBe("ready");

    confirmCancellation.mockResolvedValueOnce(
      answerOf(["B-1", "left_out", "cancelled"], ["B-2", "cancelled"]),
    );
    await flow.confirm();

    expect(flow.state.value).toBe("done");
    expect(idsOf(flow.outcome.value.cancelled)).toEqual(["B-2"]);
    expect(idsOf(flow.outcome.value.alreadyCancelled)).toEqual(["B-1"]);
  });

  it("says neither cancelled nor failed of the dates left where the request is gone by then", async () => {
    const flow = await open(entryOf("B-1"), entryOf("B-2"));
    confirmCancellation.mockResolvedValueOnce(
      answerOf(["B-1", "cancelled"], ["B-2", "failed"]),
    );
    getCancellationConfirmation.mockRejectedValueOnce(
      refusalOf(404, "booking_hook_not_found"),
    );

    await flow.confirm();

    expect(flow.state.value).toBe("done");
    expect(idsOf(flow.outcome.value.alreadyCancelled)).toEqual([]);
    expect(idsOf(flow.outcome.value.failed)).toEqual([]);
    expect(idsOf(flow.outcome.value.unconfirmed)).toEqual(["B-2"]);
  });

  it("expects a receipt only for a date with a price this page cancelled", async () => {
    const priced = {
      ...entryOf("B-1"),
      refundPreview: { originalAmountEur: 40 },
    };
    const flow = await open(priced, entryOf("B-2"));
    confirmCancellation.mockResolvedValueOnce(
      answerOf(["B-1", "failed"], ["B-2", "cancelled"]),
    );
    getCancellationConfirmation.mockResolvedValueOnce(
      previewOf(priced, entryOf("B-2", "cancelled")),
    );
    await flow.confirm();
    expect(flow.receiptExpected.value).toBe(false);

    confirmCancellation.mockResolvedValueOnce(
      answerOf(["B-1", "cancelled"], ["B-2", "left_out", "cancelled"]),
    );
    await flow.confirm();
    expect(flow.state.value).toBe("done");
    expect(flow.receiptExpected.value).toBe(true);
  });

  it("may be tried again where nothing was cancelled", async () => {
    const flow = await open(entryOf("B-1"), entryOf("B-2"));
    confirmCancellation.mockResolvedValueOnce(
      answerOf(["B-1", "failed"], ["B-2", "failed"]),
    );

    expect(await flow.confirm()).toBe(false);

    expect(flow.state.value).toBe("ready");
    expect(flow.confirmFailed.value).toBe(true);
  });
});
