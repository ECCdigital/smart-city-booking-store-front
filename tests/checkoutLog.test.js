import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { format } from "node:util";

/**
 * The checkout's completion in the BFF keeps the booking's contact data out
 * of the server's log (ECCdigital/tickets#1444): a successful checkout writes
 * nothing, and a failed one nothing of its own either (ECCdigital/tickets#1455):
 * the request line tells the API's error, never its body.
 */

const upstream = { answer: null };
vi.mock("~~/server/api/utils/serverFetch.ts", () => ({
  serverFetch: vi.fn(async () => upstream.answer),
}));

vi.stubGlobal("defineEventHandler", (handler) => handler);
vi.stubGlobal("readBody", async (event) => event.body);
vi.stubGlobal("getRequestHeader", (event, name) => event.headers[name]);
vi.stubGlobal("createError", (input) =>
  Object.assign(new Error(input.statusMessage), input),
);

const { default: completeRoute } = await import(
  "~~/server/api/checkout/complete.post.js"
);

const MAIL = "erika.mustermann@example.org";
const PHONE = "+49 170 1234567";

const event = {
  node: { req: { socket: { remoteAddress: "203.0.113.7" } } },
  headers: {},
  body: {
    tenantID: "tenant-1",
    bookableItems: [{ bookableId: "room-1", amount: 1 }],
    mail: MAIL,
    phone: PHONE,
  },
};

const output = [];

beforeEach(() => {
  upstream.answer = null;
  output.length = 0;
  for (const level of ["log", "info", "warn", "error", "debug"]) {
    vi.spyOn(console, level).mockImplementation((...args) => {
      output.push(format(...args));
    });
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the checkout's completion in the BFF", () => {
  it("writes nothing to the log when the checkout succeeds", async () => {
    upstream.answer = {
      data: {
        id: "booking-1",
        name: "Erika Mustermann",
        mail: MAIL,
        phone: PHONE,
        street: "Musterweg 1",
      },
      error: null,
    };

    const answer = await completeRoute(event);

    expect(answer.id).toBe("booking-1");
    expect(output).toEqual([]);
  });

  it("writes nothing of its own when the checkout fails", async () => {
    upstream.answer = {
      data: null,
      error: {
        status: 409,
        message: "Conflict",
        data: {
          success: false,
          error: { reason: "checkout.unknown" },
          contact: { mail: MAIL, phone: PHONE },
        },
      },
    };

    await expect(completeRoute(event)).rejects.toMatchObject({
      statusCode: 409,
    });

    expect(output).toEqual([]);
  });
});
