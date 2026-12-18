// @vitest-environment jsdom
import * as Vue from "vue";
import { afterEach, describe, expect, it } from "vitest";
import { createI18n, useI18n } from "vue-i18n";

import * as amountLimits from "~/utils/amountLimits";
import * as checkoutErrors from "~/utils/checkoutErrors.js";
import de from "~~/i18n/locales/de.json";
import en from "~~/i18n/locales/en.json";
import { compiledComponent } from "./support/compiledComponent.js";

// The quantity of a mandatory add-on in the summary
// (ECCdigital/tickets#250): synchronous, it is shown with what it follows
// and cannot be changed; set free, it is chosen from 1 on.
//
// Nuxt is not booted (see vitest.config.ts): the component is compiled with
// its script, its imports come from the map below and Nuxt's auto-imports
// are handed in.

const COMPONENT = "components/checkout/PriceSummaryBar.vue";

const modules = {
  vue: Vue,
  "~/utils/amountLimits": amountLimits,
  "~/utils/checkoutErrors.js": checkoutErrors,
  "~/composables/checkout/useCheckoutErrorMessage.js": {
    useCheckoutErrorMessage: () => () => ({ text: "" }),
  },
  "~/composables/utils/useFormatting.js": {
    useFormatting: () => ({ formatPrice: (value) => `${value} €` }),
  },
  "~/composables/utils/useBreakpointCheck.js": {
    useBreakpointCheck: () => ({ isGreaterThanLg: Vue.ref(true) }),
  },
  "~/components/CancellationRefundTierDisclosure.vue": {
    default: { render: () => null },
  },
};

const autoImports = { computed: Vue.computed, ref: Vue.ref, useI18n };

let app;
afterEach(() => app?.unmount());

/** The summary of drinks ×3 with their mandatory room. */
function mountSummary(props) {
  const updates = [];
  const root = document.createElement("div");
  app = Vue.createApp(compiledComponent(COMPONENT, { modules, autoImports }), {
    summary: {
      items: [
        { id: "drinks", label: "Getränke", amountEur: 30 },
        { id: "room", label: "Raum", amountEur: 60 },
      ],
      errors: [],
      taxAmount: 0,
      total: 90,
    },
    leadBookableId: "drinks",
    mandatoryIds: ["room"],
    ...props,
    "onUpdate:amount": (update) => updates.push(update),
  });
  app.use(createI18n({ legacy: false, locale: "de", messages: { de, en } }));
  app.component("UIcon", { render: () => null });
  app.component("UButton", { render: () => null });
  app.mount(root);
  return { root, updates };
}

describe("quantity of a mandatory add-on in the summary", () => {
  it("shows a synchronous one with what it follows, without a choice", () => {
    const { root } = mountSummary({
      amounts: { drinks: 3, room: 3 },
      followedTitles: { room: "Getränke" },
    });

    expect(
      root
        .querySelector('[aria-label="Anzahl für Raum: 3"]')
        .textContent.trim(),
    ).toBe("3");
    expect(root.textContent).toContain("Anzahl richtet sich nach: Getränke");
    expect(
      [...root.querySelectorAll("input")].map((input) =>
        input.getAttribute("aria-label"),
      ),
    ).toEqual(["Anzahl für Getränke"]);
  });

  it("lets a free one be chosen from 1 on", () => {
    const { root, updates } = mountSummary({
      amounts: { drinks: 3, room: 1 },
    });

    const button = (label) => root.querySelector(`[aria-label="${label}"]`);
    expect(button("Anzahl verringern: Raum").disabled).toBe(true);
    button("Anzahl erhöhen: Raum").click();
    expect(updates).toEqual([{ id: "room", amount: 2 }]);
    expect(root.textContent).not.toContain("richtet sich nach");
  });

  it("stops where another position holds the quantity up", () => {
    const { root, updates } = mountSummary({
      amounts: { drinks: 3, room: 3 },
      minAmounts: { drinks: 1, room: 3 },
    });

    const button = (label) => root.querySelector(`[aria-label="${label}"]`);
    expect(button("Anzahl verringern: Raum").disabled).toBe(true);
    const input = root.querySelector('input[aria-label="Anzahl für Raum"]');
    input.value = "2";
    input.dispatchEvent(new Event("change"));
    expect(input.value).toBe("3");
    expect(updates).toEqual([{ id: "room", amount: 3 }]);
  });

  it("takes out a chosen add-on at its lowest quantity", () => {
    const { root, updates } = mountSummary({
      amounts: { drinks: 3, room: 3 },
      minAmounts: { drinks: 1, room: 3 },
      mandatoryIds: [],
    });

    root.querySelector('[aria-label="Anzahl verringern: Raum"]').click();
    expect(updates).toEqual([{ id: "room", amount: 0 }]);
  });
});

// The quantities of a series (ECCdigital/tickets#1725): its one line holds
// the price of all positions and dates, so the positions have rows of their
// own, also while dates are refused.
describe("quantities of a series in the summary", () => {
  const line = {
    id: "room",
    label: "Raum + 4 × Stühle – Serie mit 3 Terminen",
    amountEur: 150,
    skipQuantity: true,
  };
  const series = (props) => ({
    summary: { items: [line], errors: [], taxAmount: 0, total: 150 },
    leadBookableId: "room",
    mandatoryIds: ["chairs"],
    seriesPositions: [
      { id: "room", label: "Raum" },
      { id: "chairs", label: "Stühle" },
    ],
    amounts: { room: 1, chairs: 4 },
    ...props,
  });
  const button = (root, label) => root.querySelector(`[aria-label="${label}"]`);
  const inputLabels = (root) =>
    [...root.querySelectorAll("input")].map((input) =>
      input.getAttribute("aria-label"),
    );

  it("are chosen beside the line of all dates", () => {
    const { root, updates } = mountSummary(series());

    expect(root.textContent).toContain("Anzahl je Termin");
    expect(inputLabels(root)).toEqual(["Anzahl für Raum", "Anzahl für Stühle"]);
    button(root, "Anzahl erhöhen: Stühle").click();
    button(root, "Anzahl erhöhen: Raum").click();
    expect(updates).toEqual([
      { id: "chairs", amount: 5 },
      { id: "room", amount: 2 },
    ]);
    expect(root.textContent).toContain(line.label);
    expect(root.textContent).toContain("150 €");
  });

  it("keep a mandatory add-on in, from 1 on", () => {
    const { root, updates } = mountSummary(
      series({ amounts: { room: 1, chairs: 1 } }),
    );

    expect(button(root, "Anzahl verringern: Stühle").disabled).toBe(true);
    const input = button(root, "Anzahl für Stühle");
    input.value = "0";
    input.dispatchEvent(new Event("change"));
    expect(updates).toEqual([{ id: "chairs", amount: 1 }]);
  });

  it("are locked where they follow another position", () => {
    const { root } = mountSummary(
      series({
        amounts: { room: 3, chairs: 3 },
        followedTitles: { chairs: "Raum" },
      }),
    );

    expect(inputLabels(root)).toEqual(["Anzahl für Raum"]);
    expect(button(root, "Anzahl für Stühle: 3").textContent.trim()).toBe("3");
    expect(root.textContent).toContain("Anzahl richtet sich nach: Raum");
  });

  it("stop at the limit", () => {
    const { root } = mountSummary(
      series({
        amounts: { room: 1, chairs: 2 },
        maxAmounts: { chairs: 2 },
        maxAmountsPerBooking: { chairs: 2 },
      }),
    );

    expect(button(root, "Anzahl erhöhen: Stühle").disabled).toBe(true);
    expect(root.textContent).toContain("Höchstens 2 je Buchung");
  });

  it("can be lowered while the dates are refused", () => {
    const { root, updates } = mountSummary(
      series({
        summary: {
          items: [],
          errors: [
            { id: "room@1", label: "Raum", reason: "x" },
            { id: "room@2", label: "Raum", reason: "x" },
          ],
          taxAmount: 0,
          total: 0,
        },
      }),
    );

    expect(inputLabels(root)).toEqual(["Anzahl für Raum", "Anzahl für Stühle"]);
    button(root, "Anzahl verringern: Stühle").click();
    expect(updates).toEqual([{ id: "chairs", amount: 3 }]);
  });
});
