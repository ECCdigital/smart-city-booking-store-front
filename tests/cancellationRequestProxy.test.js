import * as h3 from "h3";
import { beforeEach, describe, expect, it, vi } from "vitest";

// The BFF of the cancellation pages. The key in the mail's link, a token or
// the id of the cancellation request, stands in for the sign-in, so no session
// goes along, and only the fields the backend reads go through. The routes run on real h3 with the real API wrapper; `$fetch`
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
const { default: previewRoute } = await route("cancellation-confirmation.get");
const { default: confirmRoute } = await route("cancellation-confirmation.post");

const PATH = "/api/bookings/:tenantID/:bookingId/cancellation-request";
const CONFIRMATION_PATH =
  "/api/bookings/:tenantID/:bookingId/cancellation-confirmation";
const app = h3.createApp();
app.use(
  h3
    .createRouter()
    .get(PATH, viewRoute)
    .post(PATH, requestRoute)
    .get(CONFIRMATION_PATH, previewRoute)
    .post(CONFIRMATION_PATH, confirmRoute),
);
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

  it.each(["booking", "series"])("hands the scope on: %s", async (scope) => {
    await send({ token: "abc", reason: "Krank", scope });

    expect(calls[0].body).toEqual({ token: "abc", reason: "Krank", scope });
  });

  it.each(["all", "", "SERIES", null, 1, ["series"], { series: true }])(
    "hands no other scope on (%o)",
    async (scope) => {
      await send({ token: "abc", reason: "Krank", scope });

      expect(calls[0].body).toEqual({ token: "abc", reason: "Krank" });
    },
  );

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
    [409, "series_not_cancellable"],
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

describe("the confirmation of a cancellation request", () => {
  const HOOK_URL = "http://backend/api/stadthalle/bookings/B-1/hooks";
  const URL_PATH =
    "https://shop.example/api/bookings/stadthalle/B-1/cancellation-confirmation";

  const preview = (search = "?hookId=h-1", headers = {}) =>
    handle(new Request(`${URL_PATH}${search}`, { headers }));
  const confirm = (body = { hookId: "h-1" }, headers = {}) =>
    handle(
      new Request(URL_PATH, {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify(body),
      }),
    );

  it("hands the preview of the request on, and confirms nothing by it", async () => {
    backend.answer = { cancellable: true, bookings: [{ id: "B-1" }] };

    const response = await preview();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      success: true,
      data: backend.answer,
    });
    expect(calls).toEqual([
      {
        url: `${HOOK_URL}/h-1/cancellation-refund-preview`,
        method: "GET",
        query: undefined,
        body: undefined,
        headers: {},
      },
    ]);
  });

  it("confirms with the id of the body", async () => {
    backend.answer = { bookings: [{ id: "B-1", outcome: "cancelled" }] };

    const response = await confirm({ hookId: " h-1 ", force: true });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      success: true,
      data: backend.answer,
    });
    expect(calls).toEqual([
      {
        url: `${HOOK_URL}/h-1/release`,
        method: "GET",
        query: undefined,
        body: undefined,
        headers: {},
      },
    ]);
  });

  it("asks for the confirmation only once: a GET that cancels is not repeated", async () => {
    refuse(500);

    await confirm();

    // ofetch repeats a failed GET by itself unless told not to.
    expect($fetch.mock.lastCall[1].retry).toBe(false);
  });

  it("sends no session, so an expired one does not stand in the way", async () => {
    const stale = { cookie: "access-token=stale" };
    await preview(undefined, stale);
    await confirm(undefined, stale);

    expect(calls.map(({ headers }) => headers)).toEqual([{}, {}]);
  });

  it("answers 404 itself where the link names no request", async () => {
    for (const response of [
      await preview(""),
      await preview("?hookId=a&hookId=b"),
      await confirm({}),
      await confirm({ hookId: " " }),
    ]) {
      expect(response.status).toBe(404);
      expect((await response.json()).data).toEqual({
        code: "booking_hook_not_found",
      });
    }
    expect(calls).toEqual([]);
  });

  it("encodes the id, so it stays one part of the path", async () => {
    await preview(`?hookId=${encodeURIComponent("a/../b?c")}`);

    expect(calls[0].url).toBe(
      `${HOOK_URL}/a%2F..%2Fb%3Fc/cancellation-refund-preview`,
    );
  });

  it.each([
    [404, "booking_hook_not_found"],
    [409, "booking_ended"],
    [403, "booking_user_cancellation_disabled"],
    [409, "invalid_transition"],
    [409, "cancellation_request_changed"],
    [409, "no_date_cancellable"],
  ])("passes %i %s on as it is", async (status, code) => {
    refuse(status, code);

    const response = await confirm();

    expect(response.status).toBe(status);
    expect((await response.json()).data).toMatchObject({ code });
  });

  it("passes a 500 on, and answers 502 where the backend does not", async () => {
    refuse(500);
    expect((await preview()).status).toBe(500);
    expect((await confirm()).status).toBe(500);

    backend.refusal = new TypeError("fetch failed");
    expect((await preview()).status).toBe(502);
    expect((await confirm()).status).toBe(502);
  });
});
