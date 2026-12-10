import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope } from "vue";

import { useScheduledValidation } from "~/composables/checkout/useScheduledValidation.js";
import { isFreeCheckout } from "~/utils/checkoutSubmit.js";

// The review step completes with „Verbindlich buchen“ only when nothing is
// to pay for certain; anything less certain reads „Zahlungspflichtig
// buchen“ (§ 312j Abs. 3 BGB, ECCdigital/tickets#1617).

const row = (id, price = 0) => ({ id, price });
const summary = (overrides = {}) => ({
  items: [row("room")],
  taxAmount: 0,
  total: 0,
  errors: [],
  ...overrides,
});

describe("isFreeCheckout", () => {
  it("is not free while a price check runs, whatever the last one said", () => {
    expect(isFreeCheckout(summary(), { validating: true })).toBe(false);
  });

  it("is not free when an item was refused, even at 0 EUR", () => {
    const refused = summary({
      errors: [{ id: "room", reason: "checkout.not_available" }],
    });

    expect(isFreeCheckout(refused)).toBe(false);
  });

  it("is not free when one cent is to pay", () => {
    expect(
      isFreeCheckout(summary({ items: [row("room", 0.01)], total: 0.01 })),
    ).toBe(false);
  });

  it("is not free without any item", () => {
    expect(isFreeCheckout(summary({ items: [] }))).toBe(false);
    expect(isFreeCheckout(null)).toBe(false);
  });

  it("is free when every item is checked, none refused and the total is 0 EUR", () => {
    const free = summary({ items: [row("room"), row("beamer")] });

    expect(isFreeCheckout(free)).toBe(true);
    expect(isFreeCheckout(free, { validating: false })).toBe(true);
  });
});

describe("a price check scheduled after removing a 100 % coupon", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("asks for payment from the click on, before the check has started", () => {
    const validate = vi.fn();
    const { scheduled, schedule } = useScheduledValidation(validate, 200);
    const lastResult = summary();

    expect(isFreeCheckout(lastResult, { validating: scheduled.value })).toBe(
      true,
    );

    schedule();
    vi.advanceTimersByTime(150);

    expect(validate).not.toHaveBeenCalled();
    expect(isFreeCheckout(lastResult, { validating: scheduled.value })).toBe(
      false,
    );

    vi.advanceTimersByTime(50);

    expect(validate).toHaveBeenCalledTimes(1);
    expect(scheduled.value).toBe(false);
  });

  it("is no longer scheduled once cancelled", () => {
    const validate = vi.fn();
    const { scheduled, schedule, cancel } = useScheduledValidation(
      validate,
      200,
    );

    schedule();
    cancel();
    vi.advanceTimersByTime(200);

    expect(scheduled.value).toBe(false);
    expect(validate).not.toHaveBeenCalled();
  });

  it("does not check the price once the checkout is left before the check starts", () => {
    const validate = vi.fn();
    const scope = effectScope();
    const { scheduled, schedule } = scope.run(() =>
      useScheduledValidation(validate, 200),
    );

    schedule();
    vi.advanceTimersByTime(150);
    scope.stop();
    vi.advanceTimersByTime(50);

    expect(validate).not.toHaveBeenCalled();
    expect(scheduled.value).toBe(false);
  });
});
