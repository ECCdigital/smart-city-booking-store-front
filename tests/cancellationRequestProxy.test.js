import * as h3 from "h3";
import { beforeEach, describe, expect, it, vi } from "vitest";

// The BFF of the cancellation page. The link's token stands in for the
// sign-in, so no session goes along, and only the fields the backend reads
// go through. The routes run on real h3 with the real API wrapper; `$fetch`
// stands in for the backend and records what the storefront sends.

vi.mock("~~/server/api/utils/logger.js", () => ({
  logger: { warn: () => {}, info: () => {}, error: () => {} },
  currentRequest: () => undefined,
}));

const calls = [];
const backend = { answer: undefined, refusal: null };

vi.stubGlobal("useRuntimeConfig", () => ({ apiBaseUrl: "http://backend" }));
vi.stubGlobal(
  "$fetch",
  vi.fn(async (url, { method, query, body, headers }) => {
    calls.push({ url, method, query, body, headers: { ...headers } });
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

const route = (file) =>
  import(`../server/api/bookings/[tenantID]/[bookingId]/${file}.js`);
const { default: viewRoute } = await route("cancellation-request.get");
const { default: requestRoute } = await route("cancellation-request.post");

const PATH = "/api/bookings/:tenantID/:bookingId/cancellation-request";
const app = h3.createApp();
app.use(h3.createRouter().get(PATH, viewRoute).post(PATH, requestRoute));
const handle = h3.toWebHandler(app);

const BACKEND_URL = "http://backend/api/stadthalle/bookings/B-1/request-reject";

function ask(search = "", init = {}) {
  return handle(
    new Request(
      `https://shop.example/api/bookings/stadthalle/B-1/cancellation-request${search}`,
      init,
    ),
  );
}

function send(body, headers = {}) {
  return ask("", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

/** A `$fetch` the backend refused, with its status and error body. */
function refuse(statusCode, code) {
  backend.refusal = {
    statusCode,
    statusMessage: "Refused",
    data: { code, message: code },
  };
}

beforeEach(() => {
  calls.length = 0;
  backend.answer = undefined;
  backend.refusal = null;
});

describe("the view of the cancellation page", () => {
  it("hands the token on and the backend's view back", async () => {
    backend.answer = { booking: { id: "B-1" }, cancellable: true };

    const response = await ask("?token=abc.d-e_f&lang=en");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      success: true,
      data: backend.answer,
    });
    expect(calls).toEqual([
      {
        url: BACKEND_URL,
        method: "GET",
        query: { token: "abc.d-e_f" },
        body: undefined,
        headers: {},
      },
    ]);
  });

  it("asks without a token where the link has none", async () => {
    await ask();
    await ask("?token=a&token=b");

    expect(calls.map(({ query }) => query)).toEqual([undefined, undefined]);
  });

  it("sends no session, so an expired one does not stand in the way", async () => {
    await ask("?token=abc", { headers: { cookie: "access-token=stale" } });

    expect(calls[0].headers).toEqual({});
  });

  it("passes the backend's 404 on with its code", async () => {
    refuse(404, "booking_not_found");

    const response = await ask("?token=wrong");

    expect(response.status).toBe(404);
    expect((await response.json()).data).toEqual({
      code: "booking_not_found",
      message: "booking_not_found",
    });
  });

  it("encodes the path", async () => {
    await handle(
      new Request(
        "https://shop.example/api/bookings/a%20b/B%C3%BC/cancellation-request",
      ),
    );

    expect(calls[0].url).toBe(
      "http://backend/api/a%20b/bookings/B%C3%BC/request-reject",
    );
  });
});

describe("the cancellation request", () => {
  it("sends the token, the reason and the bank details, trimmed", async () => {
    backend.answer = "Created";

    const response = await send({
      token: "abc.def",
      reason: " Krank ",
      bankDetails: {
        accountHolder: " Erika Musterfrau ",
        iban: "DE89370400440532013000",
        bic: "COBADEFFXXX",
        bankName: "Musterbank",
      },
    });

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ success: true });
    expect(calls).toEqual([
      {
        url: BACKEND_URL,
        method: "POST",
        query: undefined,
        body: {
          token: "abc.def",
          reason: "Krank",
          bankDetails: {
            accountHolder: "Erika Musterfrau",
            iban: "DE89370400440532013000",
            bic: "COBADEFFXXX",
            bankName: "Musterbank",
          },
        },
        headers: {},
      },
    ]);
  });

  it("lets through only the fields the backend reads", async () => {
    await send(
      {
        token: "abc",
        reason: "Krank",
        status: "cancelled",
        refundAmountEur: 1000,
        bankDetails: { iban: "DE89", bic: "", owner: "x" },
      },
      { cookie: "access-token=session" },
    );

    expect(calls[0].body).toEqual({
      token: "abc",
      reason: "Krank",
      bankDetails: { iban: "DE89" },
    });
    expect(calls[0].headers).toEqual({});
  });

  it("leaves empty bank details out: to settle by e-mail", async () => {
    await send({ token: "abc", reason: "Krank", bankDetails: { iban: " " } });

    expect(calls[0].body).toEqual({ token: "abc", reason: "Krank" });
  });

  it.each([
    [404, "booking_not_found"],
    [409, "booking_ended"],
    [403, "booking_user_cancellation_disabled"],
    [400, "reason_required"],
    [400, "iban_invalid"],
    [400, "bic_invalid"],
    [409, "invalid_transition"],
  ])("passes %i %s on as it is", async (status, code) => {
    refuse(status, code);

    const response = await send({ token: "abc", reason: "Krank" });

    expect(response.status).toBe(status);
    expect((await response.json()).data).toEqual({ code, message: code });
  });

  it("answers 502 where the backend does not answer", async () => {
    backend.refusal = new TypeError("fetch failed");

    expect((await send({ token: "abc", reason: "Krank" })).status).toBe(502);
  });
});
