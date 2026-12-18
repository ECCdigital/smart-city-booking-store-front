// @vitest-environment jsdom
import * as Vue from "vue";
import { afterEach, describe, expect, it } from "vitest";
import { createI18n, useI18n } from "vue-i18n";

import * as businessBooking from "~/utils/businessBooking.js";
import * as checkoutSubmit from "~/utils/checkoutSubmit";
import de from "~~/i18n/locales/de.json";
import { compiledComponent } from "./support/compiledComponent.js";

// The line of a series on the review page (ECCdigital/tickets#1725) names each
// date with its price, as the price check gave it.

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

function mountReview(props) {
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
        items: [
          {
            id: "room",
            label: "Raum + 4 × Stühle – Serie mit 2 Terminen",
            amountEur: 120,
            skipQuantity: true,
          },
        ],
        taxAmount: 0,
        total: 120,
        errors: [],
      },
      contact: {},
      leadBookableId: "room",
      amounts: { room: 1 },
      groupBookingAttempts: [
        { start: 1, end: 2 },
        { start: 3, end: 4 },
      ],
      groupBookingAttemptStatuses: {
        1: { valid: true, userPriceEur: 50 },
        3: { valid: true, userPriceEur: 70 },
      },
      ...props,
    },
  );
  app.config.warnHandler = () => {};
  app.use(createI18n({ legacy: false, locale: "de", messages: { de } }));
  app.mount(root);
  return root.textContent;
}

describe("the dates of a series on the review page", () => {
  it("show their prices, which add up to the line", () => {
    const text = mountReview();

    expect(text).toContain("50 €");
    expect(text).toContain("70 €");
  });

  it("show none while the prices are checked", () => {
    const text = mountReview({ isValidating: true });

    expect(text).not.toContain("50 €");
    expect(text).not.toContain("70 €");
  });
});
