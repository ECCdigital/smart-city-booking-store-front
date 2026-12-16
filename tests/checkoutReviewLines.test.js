// @vitest-environment jsdom
import * as Vue from "vue";
import { afterEach, describe, expect, it } from "vitest";
import { createI18n, useI18n } from "vue-i18n";

import * as businessBooking from "~/utils/businessBooking.js";
import * as checkoutSubmit from "~/utils/checkoutSubmit";
import de from "~~/i18n/locales/de.json";
import { compiledComponent } from "./support/compiledComponent.js";

// The booked positions on the review page (ECCdigital/tickets#250): the one
// line of a series holds the price of several positions and dates, so it is
// not divided by the amount of the lead offer.

const stub = { default: { render: () => null } };
const modules = {
  vue: Vue,
  "~/composables/api/useCheckout.js": { useCheckout: () => ({}) },
  "~/composables/utils/useFormatting.js": {
    useFormatting: () => ({
      formatPrice: (value) => `${value} €`,
      formatDay: String,
      formatTime: String,
    }),
  },
  "~/utils/businessBooking.js": businessBooking,
  "~/utils/checkoutSubmit": checkoutSubmit,
  "~/composables/utils/useBreakpointCheck.js": {
    useBreakpointCheck: () => ({ isGreaterThanLg: Vue.ref(true) }),
  },
  "~/components/CancellationRefundTierList.vue": stub,
  "~/components/CancellationRefundTierDisclosure.vue": stub,
  "~/components/checkout/CheckoutWithdrawalTerms.vue": stub,
};

let app;
afterEach(() => app?.unmount());

function mountReview(item, props) {
  const root = document.createElement("div");
  app = Vue.createApp(
    compiledComponent("components/checkout/CheckoutReviewStep.vue", {
      modules,
      autoImports: {
        computed: Vue.computed,
        ref: Vue.ref,
        watch: Vue.watch,
        useI18n,
      },
    }),
    {
      summary: {
        items: [item],
        taxAmount: 0,
        total: item.amountEur,
        errors: [],
      },
      contact: {},
      leadBookableId: "room",
      amounts: { room: 10 },
      ...props,
    },
  );
  app.config.warnHandler = () => {};
  app.use(createI18n({ legacy: false, locale: "de", messages: { de } }));
  app.mount(root);
  return root.textContent;
}

describe("a booked position on the review page", () => {
  it("shows its amount and the price of one", () => {
    expect(
      mountReview({ id: "room", label: "Raum", amountEur: 1000 }),
    ).toContain("10 × 100 €");
  });

  it("shows the whole price for the one line of a series", () => {
    const text = mountReview({
      id: "room",
      label: "10 × Raum + 10 × Getränke – Serie mit 2 Terminen",
      amountEur: 2040,
      skipQuantity: true,
    });

    expect(text).not.toContain("204 €");
    expect(text).toContain("2040 €");
  });

  // ECCdigital/tickets#1725
  describe("of a series", () => {
    const line = {
      id: "room",
      label: "Raum + 4 × Stühle – Serie mit 2 Terminen",
      amountEur: 120,
      skipQuantity: true,
    };
    const series = {
      groupBookingAttempts: [
        { start: 1, end: 2 },
        { start: 3, end: 4 },
      ],
      groupBookingAttemptStatuses: {
        1: { valid: true, userPriceEur: 50 },
        3: { valid: true, userPriceEur: 70 },
      },
    };

    it("shows the price of each date, which add up to the line", () => {
      const text = mountReview(line, series);

      expect(text).toContain("50 €");
      expect(text).toContain("70 €");
    });

    it("shows none while the prices are checked", () => {
      const text = mountReview(line, { ...series, isValidating: true });

      expect(text).not.toContain("50 €");
    });
  });
});
