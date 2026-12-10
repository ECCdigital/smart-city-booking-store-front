import { describe, expect, it } from "vitest";

import de from "~~/i18n/locales/de.json";
import en from "~~/i18n/locales/en.json";
import checkoutReasons from "~~/shared/checkoutReasons.json";

// Every code of the backend's `CHECKOUT_REASONS` has a text in German and
// English: the cause first, then the action (ECCdigital/tickets#1515).
// `shared/checkoutReasons.json` is the copy of the backend's list that
// `node scripts/checkout-reasons.mjs` writes; `--check` compares it with the
// backend.

// The storefront adds codes of its own: the general messages of the check
// and of the completion, the series whose dates were refused for different
// reasons, and a period whose end is not after its start.
const ownCodes = [
  "checkout.unknown_error",
  "checkout.completion_failed",
  "checkout.group_booking_partial_failure",
  "checkout.end_before_start",
];

const codes = Object.values(checkoutReasons.reasons);

const textAt = (messages, path) =>
  path.split(".").reduce((node, part) => node?.[part], messages);

const hasText = (value) => typeof value === "string" && value.trim() !== "";

/** The codes of `codes` without a cause or an action in `messages`. */
function codesWithoutText(codes, messages) {
  return codes.filter(
    (code) =>
      !hasText(textAt(messages, `${code}.cause`)) ||
      !hasText(textAt(messages, `${code}.action`)),
  );
}

describe("the copy of the backend's checkout reasons", () => {
  it("lists codes of the checkout", () => {
    expect(codes.length).toBeGreaterThan(0);
    for (const code of codes) expect(code).toMatch(/^checkout\.[a-z_]+$/);
  });
});

describe.each([
  ["de", de],
  ["en", en],
])("%s", (_locale, messages) => {
  it("has a cause and an action for each code", () => {
    expect(codesWithoutText(codes, messages)).toEqual([]);
  });

  it("names the limit of a refusal of the duration", () => {
    for (const code of ["checkout.duration_too_short", "checkout.duration_too_long"]) {
      expect(textAt(messages, `${code}.causeWithLimit`)).toContain("{duration}");
    }
  });

  it("has a cause and an action for each code of the storefront", () => {
    expect(codesWithoutText(ownCodes, messages)).toEqual([]);
  });

  it("fails for a code without a text", () => {
    expect(codesWithoutText([...codes, "checkout.not_yet_known"], messages)).toEqual([
      "checkout.not_yet_known",
    ]);
  });

  it("fails for a code with a cause but no action", () => {
    const halfway = {
      checkout: { ...messages.checkout, event_full: { cause: "Ausgebucht." } },
    };

    expect(codesWithoutText(codes, halfway)).toEqual(["checkout.event_full"]);
  });
});
