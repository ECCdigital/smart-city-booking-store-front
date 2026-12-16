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

function mountReview(item) {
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
});
