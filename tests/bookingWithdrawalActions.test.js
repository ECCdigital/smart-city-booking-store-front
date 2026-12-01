// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";

import * as Vue from "vue";
import { compileTemplate, parse } from "vue/compiler-sfc";
import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "~~/i18n/locales/de.json";
import en from "~~/i18n/locales/en.json";
import {
  rightOfWithdrawalUrlOf,
  withdrawalMenuItemOf,
} from "~/utils/bookingWithdrawal.js";

// The withdrawal beyond the detail page: an entry in the BookingCard's
// menu, and the withdrawal terms in the checkout's last step with a link to
// the tenant's right of withdrawal.
//
// Nuxt is not booted (see vitest.config.ts): the component's template is
// compiled and mounted with the state its script would provide.

const MAILTO =
  "mailto:amt@stadt.de?subject=Widerruf%20der%20Buchung%20B-1&body=Sehr%20geehrte%20Damen%20und%20Herren";
const DOCUMENT_URL = "https://api.stadt.de/api/v2/tenant1/media/m-1/file";

function tOf(locale) {
  return createI18n({ legacy: false, locale, messages: { de, en } }).global.t;
}

function bookingOf(overrides = {}) {
  return {
    id: "B-1",
    status: "confirmed",
    withdrawalUrl: MAILTO,
    ...overrides,
  };
}

describe("the BookingCard's withdrawal entry", () => {
  it("opens the backend's mail, with the hint in its slot instead of a description", () => {
    expect(withdrawalMenuItemOf(bookingOf(), tOf("de"))).toEqual({
      label: "Buchung widerrufen",
      icon: "i-lucide-mail",
      slot: "withdrawal",
      hint: "Öffnet eine vorbereitete E-Mail an den Anbieter. Der Anbieter prüft Ihren Widerruf und meldet sich bei Ihnen.",
      to: MAILTO,
      external: true,
    });
    expect(withdrawalMenuItemOf(bookingOf(), tOf("en")).label).toBe(
      "Withdraw from booking",
    );
  });

  it("is missing where the backend offers no withdrawal", () => {
    const t = tOf("de");
    expect(
      withdrawalMenuItemOf(bookingOf({ withdrawalUrl: null }), t),
    ).toBeNull();
    expect(
      withdrawalMenuItemOf(bookingOf({ withdrawalUrl: undefined }), t),
    ).toBeNull();
    expect(
      withdrawalMenuItemOf(bookingOf({ status: "cancelled" }), t),
    ).toBeNull();
  });
});

describe("rightOfWithdrawalUrlOf", () => {
  it("answers the tenant's right of withdrawal", () => {
    expect(rightOfWithdrawalUrlOf({ rightOfWithdrawalUrl: DOCUMENT_URL })).toBe(
      DOCUMENT_URL,
    );
  });

  it("answers null without one", () => {
    expect(rightOfWithdrawalUrlOf(null)).toBeNull();
    expect(rightOfWithdrawalUrlOf({})).toBeNull();
    expect(rightOfWithdrawalUrlOf({ rightOfWithdrawalUrl: null })).toBeNull();
    expect(rightOfWithdrawalUrlOf({ rightOfWithdrawalUrl: " " })).toBeNull();
  });

  it("answers null for anything but an http(s) address", () => {
    expect(
      rightOfWithdrawalUrlOf({ rightOfWithdrawalUrl: "javascript:alert(1)" }),
    ).toBeNull();
    expect(
      rightOfWithdrawalUrlOf({
        rightOfWithdrawalUrl: " java\nscript:alert(1)",
      }),
    ).toBeNull();
    expect(
      rightOfWithdrawalUrlOf({
        rightOfWithdrawalUrl: "data:text/html,<script>alert(1)</script>",
      }),
    ).toBeNull();
  });
});

const COMPONENT = "components/checkout/CheckoutWithdrawalTerms.vue";

function renderFunctionOf(path) {
  const file = join(import.meta.dirname, "../app", path);
  const { descriptor } = parse(readFileSync(file, "utf8"), { filename: file });
  const { code } = compileTemplate({
    source: descriptor.template.content,
    filename: file,
    id: path,
    compilerOptions: { mode: "function" },
  });
  return new Function("Vue", code)(Vue);
}

function mountTerms(locale, documentUrl, wide = true) {
  const i18n = createI18n({ legacy: false, locale, messages: { de, en } });
  const app = Vue.createApp({
    render: renderFunctionOf(COMPONENT),
    setup: () => ({
      documentUrl,
      wide,
      isOpen: false,
      linkClass: "",
    }),
  });
  app.use(i18n);
  app.component("UIcon", {
    setup:
      (_, { attrs }) =>
      () =>
        Vue.h("svg", attrs),
  });
  const missing = [];
  app.config.warnHandler = (message) => {
    if (message.includes("was accessed during render")) {
      missing.push(message);
    }
  };
  // The component is a row of the payment section's list.
  const root = document.createElement("dl");
  app.mount(root);
  expect(missing).toEqual([]);
  return root;
}

const textOf = (element) =>
  element.textContent
    .replace(/\u00ad/g, "")
    .replace(/\s+/g, " ")
    .trim();

const TERMS_DE =
  "Bei privaten Buchungen können Sie innerhalb von 14 Tagen nach der Buchung widerrufen. Ob ein Widerruf zulässig ist, prüft der Anbieter. Bei geschäftlichen Buchungen gilt kein gesetzliches Widerrufsrecht.";

describe("the checkout's withdrawal terms", () => {
  it("is a row of the list, label beside the terms where the column is wide", () => {
    const root = mountTerms("de", null);

    expect(textOf(root.querySelector("dt"))).toBe("Widerrufsbedingungen");
    expect(root.querySelector("dt").className).not.toContain("sr-only");
    expect(textOf(root.querySelector("dd p"))).toBe(TERMS_DE);
    expect(root.querySelector("details")).toBeNull();
  });

  it("breaks its label only after „Widerrufs-“", () => {
    const label = mountTerms("de", null).querySelector("dt").textContent.trim();

    expect(label).toBe("Widerrufs\u00adbedingungen");
  });

  it("opens on demand on narrow screens, the label kept for screen readers", () => {
    const root = mountTerms("de", DOCUMENT_URL, false);

    expect(root.querySelector("dt").className).toContain("sr-only");
    expect(textOf(root.querySelector("summary"))).toBe(
      "Widerrufsbedingungen Anzeigen",
    );
    expect(textOf(root.querySelector("details p"))).toBe(TERMS_DE);
    expect(root.querySelector("details a").getAttribute("href")).toBe(
      DOCUMENT_URL,
    );
  });

  it("has no link without a right of withdrawal", () => {
    expect(mountTerms("de", null).querySelector("a")).toBeNull();
    expect(mountTerms("de", null, false).querySelector("a")).toBeNull();
  });

  it("links the right of withdrawal in a new tab, and says so", () => {
    const link = mountTerms("de", DOCUMENT_URL).querySelector("a");

    expect(link.getAttribute("href")).toBe(DOCUMENT_URL);
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(textOf(link)).toBe("Widerrufsbelehrung (öffnet in neuem Tab)");
    expect(link.querySelector("svg").getAttribute("aria-hidden")).toBe("true");
  });

  it("speaks English too", () => {
    const root = mountTerms("en", DOCUMENT_URL);

    expect(textOf(root.querySelector("dt"))).toBe("Withdrawal terms");
    expect(textOf(root.querySelector("a"))).toBe(
      "Withdrawal policy (opens in a new tab)",
    );
  });
});

describe("the cancellation terms' label in the summary", () => {
  it("breaks only after „Stornierungs-“", () => {
    expect(tOf("de")("checkout.review.cancellationTermsLabel")).toBe(
      "Stornierungs\u00adbedingungen",
    );
  });
});

describe("the business booking's tooltip", () => {
  it("names business bookings and the statutory right of withdrawal", () => {
    expect(tOf("de")("checkout.data.businessBookingHint")).toBe(
      "Buchungen für Unternehmen, Vereine oder Behörden gelten als geschäftlich. Ist das Feld nicht markiert, gilt die Buchung als privat. Nur für private Buchungen gilt das gesetzliche Widerrufsrecht, nach dem die Buchung innerhalb von 14 Tagen kostenfrei widerrufen werden kann.",
    );
    expect(tOf("en")("checkout.data.businessBookingHint")).toMatch(
      /Only private bookings have the statutory right of withdrawal/,
    );
  });
});
