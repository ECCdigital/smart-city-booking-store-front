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
  checkoutErrorMessage,
  providerContactOf,
} from "~/utils/checkoutErrors.js";

// A completion that failed in a way the booker cannot fix keeps its message
// on the review step, the provider's contact in the sentence
// of its action, phone and mail as links: a toast would be gone before the
// booking number or the contact is noted.
//
// Nuxt is not booted (see vitest.config.ts): the component's template is
// compiled and mounted with the state its script would provide.

const COMPONENT = "components/checkout/CheckoutCompletionAlert.vue";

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

const stubs = {
  UAlert: {
    props: ["title"],
    inheritAttrs: false,
    setup: (props, { slots, attrs }) => () =>
      Vue.h("div", { role: attrs.role }, [
        Vue.h("strong", props.title),
        slots.description?.(),
      ]),
  },
};

const TENANT = {
  name: "Testmandant",
  contactName: "Marvin Anders",
  phone: "04641 / 78 58",
  mail: "info@example.test",
};

function mountAlert(locale, answer, { title = "", tenant = TENANT } = {}) {
  const i18n = createI18n({ legacy: false, locale, messages: { de, en } });
  const { t, te } = i18n.global;
  const message = checkoutErrorMessage(
    answer,
    { t, te },
    { stage: "complete", contact: providerContactOf(tenant) },
  );
  const state = {
    t,
    message,
    title,
    LINK_CLASS: "",
    booked: message.bookingIds.length > 0,
    CHECKOUT_ERROR_UI: {},
  };
  const app = Vue.createApp({
    render: renderFunctionOf(COMPONENT),
    setup: () => state,
  });
  app.use(i18n);
  for (const [name, component] of Object.entries(stubs)) {
    app.component(name, component);
  }
  const missing = [];
  app.config.warnHandler = (warning) => {
    if (warning.includes("was accessed during render")) missing.push(warning);
  };
  const root = document.createElement("div");
  app.mount(root);
  expect(missing).toEqual([]);
  return { root, message };
}

const textOf = (element) => element.textContent.replace(/\s+/g, " ").trim();
const sentence = (root) => textOf(root.querySelector("p"));
const links = (root) =>
  [...root.querySelectorAll("p a")].map((a) => [
    textOf(a),
    a.getAttribute("href"),
  ]);
/** The terms of the list and their values, as pairs. */
const entries = (root) => {
  const terms = [...root.querySelectorAll("dt")].map(textOf);
  const values = [...root.querySelectorAll("dd")].map(textOf);
  return terms.map((term, index) => [term, values[index]]);
};

const CONTACT =
  "den Anbieter Testmandant (Ansprechperson: Marvin Anders, 04641 / 78 58, info@example.test)";

const paymentAfterBooking = {
  success: false,
  checkoutId: "c0ffee-42",
  error: {
    reason: "checkout.payment_provider_unavailable",
    params: { bookingId: "B-1001" },
  },
};

describe("the alert of a payment that could not start after the booking", () => {
  it("is announced and names the booking, the open payment and the provider's contact", () => {
    const { root, message } = mountAlert("de", paymentAfterBooking);

    expect(root.querySelector("[role=alert]")).not.toBeNull();
    expect(textOf(root.querySelector("strong"))).toBe(
      "Buchung angelegt, Zahlung offen",
    );
    expect(sentence(root)).toBe(
      `Ihre Buchung B-1001 ist angelegt, die Zahlung ist aber nicht abgeschlossen. Bitte buchen Sie nicht erneut, sondern wenden Sie sich an ${CONTACT}, um die Zahlung zu klären.`,
    );
    expect(sentence(root)).toBe(message.text);
    expect(entries(root)).toEqual([["Buchungsnummer:", "B-1001"]]);
    expect(textOf(root)).not.toContain("c0ffee-42");
  });

  it("links phone and mail in the sentence and keeps them out of translation", () => {
    const { root } = mountAlert("de", paymentAfterBooking);

    expect(links(root)).toEqual([
      ["04641 / 78 58", "tel:046417858"],
      ["info@example.test", "mailto:info@example.test"],
    ]);
    for (const link of root.querySelectorAll("p a")) {
      expect(link.getAttribute("translate")).toBe("no");
    }
    expect(root.querySelector("dd").getAttribute("translate")).toBe("no");
  });

  it("speaks English and names each booking of a series", () => {
    const { root } = mountAlert("en", {
      ...paymentAfterBooking,
      error: {
        reason: "checkout.payment_failed",
        params: { bookingIds: ["B-1", "B-2"] },
      },
    });

    expect(textOf(root.querySelector("strong"))).toBe(
      "Booking created, payment open",
    );
    expect(sentence(root)).toBe(
      "Your bookings B-1, B-2 have been created, but the payment is not complete. Please do not book again; contact the provider Testmandant (contact person: Marvin Anders, 04641 / 78 58, info@example.test) to settle the payment.",
    );
    expect(entries(root)).toEqual([["Booking numbers:", "B-1, B-2"]]);
  });
});

describe("the alert of an unexpected failure", () => {
  it("names the provider's contact in the sentence, without a booking number", () => {
    const { root } = mountAlert(
      "de",
      {
        success: false,
        checkoutId: "c0ffee-42",
        error: { reason: "checkout.unknown" },
      },
      { title: "Raum A" },
    );

    expect(textOf(root.querySelector("strong"))).toBe(
      "Buchung nicht abgeschlossen",
    );
    expect(sentence(root)).toBe(
      `Raum A: Die Buchung konnte nicht geprüft werden. Bitte versuchen Sie es erneut. Besteht das Problem weiter, wenden Sie sich an ${CONTACT}.`,
    );
    expect(root.querySelector("dl")).toBeNull();
  });

  it("leaves out what the provider does not name", () => {
    const { root } = mountAlert(
      "de",
      { success: false, error: { reason: "checkout.unknown" } },
      { tenant: { name: "Testmandant", mail: "info@example.test" } },
    );

    expect(sentence(root)).toMatch(
      /wenden Sie sich an den Anbieter Testmandant \(info@example\.test\)\.$/,
    );
    expect(links(root)).toEqual([
      ["info@example.test", "mailto:info@example.test"],
    ]);
  });

  it("names the provider alone where it has no contact", () => {
    const { root } = mountAlert(
      "de",
      { success: false, error: { reason: "checkout.unknown" } },
      { tenant: { name: "Testmandant" } },
    );

    expect(sentence(root)).toMatch(/wenden Sie sich an den Anbieter\.$/);
    expect(root.querySelector("a")).toBeNull();
  });
});
