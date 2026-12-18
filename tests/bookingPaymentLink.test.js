import * as h3 from "h3";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  isStaleStateFailure,
  offersPaymentLink,
  paymentLinkFailureKey,
} from "~/utils/bookingPaymentLink.js";
import { httpUrlOf, paymentUrlFor, paymentUrlOf } from "~~/shared/utils/httpUrl";
import { isOnlinePaymentProvider } from "~~/shared/utils/paymentProvider";

// „Jetzt bezahlen“ on the booking details: which booking offers the payment
// link, the message where it fails, and the BFF route that asks the backend
// for a fresh link.

const due = (overrides = {}) => ({
  id: "B-1",
  tenantId: "stadthalle",
  status: "payment_due",
  priceEur: 40,
  paymentProvider: "pmPayment",
  ...overrides,
});

describe("offersPaymentLink", () => {
  it("offers the link for an unpaid booking with an online provider", () => {
    expect(offersPaymentLink(due())).toBe(true);
    expect(offersPaymentLink(due({ paymentProvider: "giroCockpit" }))).toBe(
      true,
    );
    expect(offersPaymentLink(due({ paymentProvider: "epaybl" }))).toBe(true);
  });

  it("reads the flags of a payload without status", () => {
    expect(
      offersPaymentLink(
        due({ status: undefined, isCommitted: true, isPayed: false }),
      ),
    ).toBe(true);
  });

  it("offers none for a paid booking", () => {
    expect(offersPaymentLink(due({ status: "confirmed" }))).toBe(false);
  });

  it("offers none for the invoice or without provider", () => {
    expect(offersPaymentLink(due({ paymentProvider: "invoice" }))).toBe(false);
    expect(offersPaymentLink(due({ paymentProvider: "Invoice" }))).toBe(false);
    expect(offersPaymentLink(due({ paymentProvider: 1 }))).toBe(false);
    expect(offersPaymentLink(due({ paymentProvider: "1" }))).toBe(false);
    expect(offersPaymentLink(due({ paymentProvider: "" }))).toBe(false);
    expect(offersPaymentLink(due({ paymentProvider: undefined }))).toBe(false);
  });

  it("offers none for a provider it does not know", () => {
    expect(offersPaymentLink(due({ paymentProvider: "cash" }))).toBe(false);
  });

  it("offers none for a free booking", () => {
    expect(offersPaymentLink(due({ priceEur: 0 }))).toBe(false);
  });

  it.each(["requested", "cancelled", "rejected", "withdrawn"])(
    "offers none for a %s booking",
    (status) => {
      expect(offersPaymentLink(due({ status }))).toBe(false);
    },
  );
});

describe("paymentLinkFailureKey", () => {
  const refused = (code) => ({ data: { data: { code } } });

  it("names an already paid booking", () => {
    expect(paymentLinkFailureKey(refused(2))).toBe(
      "booking.paymentLink.alreadyPaid",
    );
  });

  it("names a booking no longer approved", () => {
    expect(paymentLinkFailureKey(refused(1))).toBe(
      "booking.paymentLink.notPayable",
    );
  });

  it("names a booking the BFF does not let be paid", () => {
    expect(paymentLinkFailureKey(refused("booking_not_found"))).toBe(
      "booking.paymentLink.notPayable",
    );
    expect(paymentLinkFailureKey(refused("payment_not_online"))).toBe(
      "booking.paymentLink.notPayable",
    );
  });

  it("names a series other than the page showed", () => {
    expect(paymentLinkFailureKey(refused("payment_scope_changed"))).toBe(
      "booking.paymentLink.scopeChanged",
    );
  });

  it("names a locker that is gone", () => {
    expect(paymentLinkFailureKey(refused(3))).toBe(
      "booking.paymentLink.lockerGone",
    );
  });

  it("falls back to the general failure", () => {
    expect(paymentLinkFailureKey(refused("payment_link_missing"))).toBe(
      "booking.paymentLink.failed",
    );
    expect(paymentLinkFailureKey(new Error("x"))).toBe(
      "booking.paymentLink.failed",
    );
    expect(paymentLinkFailureKey(undefined)).toBe("booking.paymentLink.failed");
  });
});

describe("isStaleStateFailure", () => {
  it("reloads the bookings where the state is other than shown", () => {
    expect(isStaleStateFailure("booking.paymentLink.alreadyPaid")).toBe(true);
    expect(isStaleStateFailure("booking.paymentLink.notPayable")).toBe(true);
    expect(isStaleStateFailure("booking.paymentLink.scopeChanged")).toBe(true);
    expect(isStaleStateFailure("booking.paymentLink.lockerGone")).toBe(false);
    expect(isStaleStateFailure("booking.paymentLink.failed")).toBe(false);
  });
});

describe("isOnlinePaymentProvider", () => {
  it("knows the three online providers in any case", () => {
    expect(isOnlinePaymentProvider("pmPayment")).toBe(true);
    expect(isOnlinePaymentProvider(" GIROCOCKPIT ")).toBe(true);
    expect(isOnlinePaymentProvider("ePayBL")).toBe(true);
  });

  it("knows no other", () => {
    for (const provider of ["invoice", 1, "1", "", null, undefined, "cash"]) {
      expect(isOnlinePaymentProvider(provider)).toBe(false);
    }
  });
});

describe("paymentUrlOf", () => {
  it("takes the first http(s) address of the provider's rows", () => {
    expect(
      paymentUrlOf([
        { bookingId: "B-1", url: "" },
        { bookingId: "B-1", url: " https://pay.example/1 " },
      ]),
    ).toBe("https://pay.example/1");
    expect(
      paymentUrlOf([{ bookingIds: ["B-1", "B-2"], url: "https://pay.example/g" }]),
    ).toBe("https://pay.example/g");
  });

  it("takes no address other than http(s)", () => {
    expect(paymentUrlOf([{ url: "javascript:alert(1)" }])).toBeNull();
    expect(paymentUrlOf([{ url: "/relative" }])).toBeNull();
  });

  it("finds none in an answer without rows, as for the invoice", () => {
    expect(paymentUrlOf({ manualCreation: true, bookingIds: ["B-1"] })).toBeNull();
    expect(paymentUrlOf([null])).toBeNull();
    expect(paymentUrlOf(null)).toBeNull();
    expect(paymentUrlOf(undefined)).toBeNull();
  });
});

describe("paymentUrlFor", () => {
  it("takes the row of the one booking", () => {
    expect(
      paymentUrlFor(
        [
          { bookingId: "B-2", url: "https://pay.example/2" },
          { bookingId: "B-1", url: "https://pay.example/1" },
        ],
        ["B-1"],
      ),
    ).toBe("https://pay.example/1");
  });

  it("takes the aggregated row that names every booking, in any order", () => {
    expect(
      paymentUrlFor(
        [{ bookingIds: ["B-2", "B-1"], url: "https://pay.example/g" }],
        ["B-1", "B-2"],
      ),
    ).toBe("https://pay.example/g");
  });

  it("takes no link for fewer or other bookings", () => {
    expect(
      paymentUrlFor([{ bookingId: "B-1", url: "https://pay.example/1" }], [
        "B-1",
        "B-2",
      ]),
    ).toBeNull();
    expect(
      paymentUrlFor(
        [{ bookingIds: ["B-1", "B-2", "B-3"], url: "https://pay.example/g" }],
        ["B-1", "B-2"],
      ),
    ).toBeNull();
    expect(
      paymentUrlFor([{ bookingId: "B-1", url: "javascript:x" }], ["B-1"]),
    ).toBeNull();
    expect(paymentUrlFor(null, ["B-1"])).toBeNull();
  });
});

describe("httpUrlOf", () => {
  it("keeps a trimmed http(s) address and drops the rest", () => {
    expect(httpUrlOf(" http://a.example ")).toBe("http://a.example");
    expect(httpUrlOf("mailto:a@example.org")).toBeNull();
    expect(httpUrlOf("")).toBeNull();
    expect(httpUrlOf(42)).toBeNull();
  });
});

vi.mock("~~/server/api/utils/logger.js", () => ({
  logger: { warn: () => {}, info: () => {}, error: () => {} },
  currentRequest: () => undefined,
}));

const calls = [];
const backend = {
  assigned: [],
  groups: [],
  answer: undefined,
  refusal: null,
  signedOut: false,
};

vi.stubGlobal("useRuntimeConfig", () => ({ apiBaseUrl: "http://backend" }));
vi.stubGlobal(
  "$fetch",
  vi.fn(async (url, { method, body }) => {
    calls.push({ url, method, body });
    if (url.endsWith("/api/bookings/assigned")) {
      if (backend.signedOut) {
        throw { statusCode: 401, statusMessage: "Unauthorized", data: {} };
      }
      return backend.assigned;
    }
    if (url.endsWith("/group-bookings")) return backend.groups;
    if (backend.refusal) throw backend.refusal;
    return backend.answer;
  }),
);
for (const name of [
  "defineEventHandler",
  "readBody",
  "getQuery",
  "getRouterParam",
  "getCookie",
  "setResponseStatus",
  "createError",
]) {
  vi.stubGlobal(name, h3[name]);
}

const { default: paymentRoute } = await import(
  "../server/api/bookings/[tenantID]/[bookingId]/payment.post.js"
);

const app = h3.createApp();
app.use(
  h3
    .createRouter()
    .post("/api/bookings/:tenantID/:bookingId/payment", paymentRoute),
);
const handle = h3.toWebHandler(app);

const pay = (bookingId = "B-1", body = { seriesId: null }) =>
  handle(
    new Request(
      `https://shop.example/api/bookings/stadthalle/${bookingId}/payment`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      },
    ),
  );

const paymentCalls = () => calls.filter((c) => c.url.endsWith("/payments"));

describe("POST /api/bookings/:tenantID/:bookingId/payment", () => {
  beforeEach(() => {
    calls.length = 0;
    backend.assigned = [due()];
    backend.groups = [];
    backend.answer = {
      paymentData: [{ bookingId: "B-1", url: "https://pay.example/1" }],
      bookings: [],
    };
    backend.refusal = null;
    backend.signedOut = false;
  });

  it("asks the backend for this booking alone and answers the address", async () => {
    const response = await pay();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      success: true,
      data: { url: "https://pay.example/1" },
    });
    expect(paymentCalls()).toHaveLength(1);
    expect(paymentCalls()[0]).toMatchObject({
      url: "http://backend/api/stadthalle/payments",
      method: "POST",
      body: { bookingIds: ["B-1"], aggregated: false },
    });
  });

  it("pays the open dates of a series together", async () => {
    backend.assigned = [
      due({ id: "B-1" }),
      due({ id: "B-2" }),
      due({ id: "B-3", status: "confirmed", isPayed: true }),
      due({ id: "B-4", status: "withdrawn" }),
      due({ id: "B-5", tenantId: "anderer" }),
    ];
    backend.groups = [
      { id: "G-9", bookingIds: ["X-1"] },
      { id: "G-1", bookingIds: ["B-1", "B-2", "B-3", "B-4", "B-5"] },
    ];
    backend.answer = {
      paymentData: [{ bookingIds: ["B-1", "B-2"], url: "https://pay.example/g" }],
    };

    const response = await pay("B-1", { seriesId: "G-1" });

    expect(response.status).toBe(200);
    expect((await response.json()).data).toEqual({
      url: "https://pay.example/g",
    });
    expect(paymentCalls()[0].body).toEqual({
      bookingIds: ["B-1", "B-2"],
      aggregated: true,
    });
  });

  it("takes no link that covers fewer dates of the series", async () => {
    backend.assigned = [due({ id: "B-1" }), due({ id: "B-2" })];
    backend.groups = [{ id: "G-1", bookingIds: ["B-1", "B-2"] }];
    backend.answer = {
      paymentData: [{ bookingId: "B-1", url: "https://pay.example/1" }],
    };

    const response = await pay("B-1", { seriesId: "G-1" });

    expect(response.status).toBe(502);
    expect((await response.json()).data).toEqual({
      code: "payment_link_missing",
    });
  });

  it("refuses where the page showed no series but the backend has one", async () => {
    backend.assigned = [due({ id: "B-1" }), due({ id: "B-2" })];
    backend.groups = [{ id: "G-1", bookingIds: ["B-1", "B-2"] }];

    const response = await pay("B-1", { seriesId: null });

    expect(response.status).toBe(409);
    expect((await response.json()).data).toEqual({
      code: "payment_scope_changed",
    });
    expect(paymentCalls()).toHaveLength(0);
  });

  it("refuses where the page showed a series the backend no longer has", async () => {
    const response = await pay("B-1", { seriesId: "G-1" });

    expect(response.status).toBe(409);
    expect(paymentCalls()).toHaveLength(0);
  });

  it("refuses without a sign-in and asks for no payment", async () => {
    backend.signedOut = true;

    const response = await pay();

    expect(response.status).toBe(401);
    expect(paymentCalls()).toHaveLength(0);
  });

  it("refuses a booking that is not the user's", async () => {
    const response = await pay("B-fremd");

    expect(response.status).toBe(404);
    expect((await response.json()).data).toEqual({ code: "booking_not_found" });
    expect(paymentCalls()).toHaveLength(0);
  });

  it("refuses a booking of the user in another tenant", async () => {
    backend.assigned = [due({ tenantId: "anderer" })];

    const response = await pay();

    expect(response.status).toBe(404);
    expect(paymentCalls()).toHaveLength(0);
  });

  it.each(["invoice", 1, "1", "cash"])(
    "refuses a booking paid over %s",
    async (paymentProvider) => {
      backend.assigned = [due({ paymentProvider })];

      const response = await pay();

      expect(response.status).toBe(409);
      expect((await response.json()).data).toEqual({
        code: "payment_not_online",
      });
      expect(paymentCalls()).toHaveLength(0);
    },
  );

  it("passes a refusal of the backend on", async () => {
    backend.refusal = {
      statusCode: 400,
      statusMessage: "Bad Request",
      data: { message: "All bookings must not be payed", code: 2 },
    };

    const response = await pay();

    expect(response.status).toBe(400);
    expect((await response.json()).data).toMatchObject({ code: 2 });
  });

  it("answers 502 where the backend names no address", async () => {
    backend.answer = { paymentData: [], bookings: [] };

    const response = await pay();

    expect(response.status).toBe(502);
    expect((await response.json()).data).toEqual({
      code: "payment_link_missing",
    });
  });
});
