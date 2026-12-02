import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { format } from "node:util";

/**
 * The checkout's completion in the BFF keeps the booking's contact data out
 * of the server's log (ECCdigital/tickets#1444): a successful checkout writes
 * nothing, a failed one a line with the error but not the answer's body.
 */

const upstream = { answer: null };
vi.mock("~~/server/api/utils/serverFetch.ts", () => ({
  serverFetch: vi.fn(async () => upstream.answer),
}));

vi.stubGlobal("defineEventHandler", (handler) => handler);
vi.stubGlobal("readBody", async (event) => event.body);
vi.stubGlobal("createError", (input) =>
  Object.assign(new Error(input.statusMessage), input),
);

const { default: completeRoute } = await import(
  "~~/server/api/checkout/complete.post.js"
);

const MAIL = "erika.mustermann@example.org";
const PHONE = "+49 170 1234567";

const event = {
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

  it("writes the failure as one line without the answer's body", async () => {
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

    expect(output).toHaveLength(1);
    expect(output[0]).not.toContain("\n");
    expect(output[0]).toContain("409");
    expect(output[0]).not.toContain(MAIL);
    expect(output[0]).not.toContain(PHONE);
    expect(output[0]).not.toContain("checkout.unknown");
  });
});
