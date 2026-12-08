import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { format } from "node:util";

/**
 * App code does not log itself (ECCdigital/tickets#1456): when loading a
 * booking's data fails, the composable writes no line and hands the error to
 * the page, which shows it.
 */

const failure = { statusCode: 502, statusMessage: "Bad Gateway" };

globalThis.useApiClient = () => ({
  get: vi.fn(async () => ({ data: null, error: failure })),
  post: vi.fn(async () => ({ data: null, error: failure })),
});

const { useBookings } = await import("~/composables/api/useBookings.js");

const output = [];

beforeEach(() => {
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

describe("a booking's data that fails to load", () => {
  it.each([
    ["getStatus", ["t1", "b1"]],
    ["getBookingReceipt", ["t1", "b1", "receipt.pdf"]],
    ["getBookingInvoice", ["t1", "b1", "invoice.pdf"]],
    ["getBookingCancellationReceipt", ["t1", "b1", "storno.pdf"]],
    ["getBookingWithdrawalReceipt", ["t1", "b1", "widerruf.pdf"]],
    ["getCancellationRefundPreview", ["t1", "b1"]],
    ["cancelBooking", ["t1", "b1", { reason: "Krank" }]],
  ])("%s writes no line and hands the error to the page", async (name, args) => {
    await expect(useBookings()[name](...args)).rejects.toBe(failure);
    expect(output).toEqual([]);
  });
});
