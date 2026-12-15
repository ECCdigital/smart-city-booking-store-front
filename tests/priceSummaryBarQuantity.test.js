// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";

import * as Vue from "vue";
import { compileScript, parse } from "vue/compiler-sfc";
import { afterEach, describe, expect, it } from "vitest";
import { createI18n, useI18n } from "vue-i18n";

import * as amountLimits from "~/utils/amountLimits";
import * as checkoutErrors from "~/utils/checkoutErrors.js";
import de from "~~/i18n/locales/de.json";
import en from "~~/i18n/locales/en.json";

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

/** The component as an object, its imports taken from `modules`. */
function componentOf(path) {
  const file = join(import.meta.dirname, "../app", path);
  const { descriptor } = parse(readFileSync(file, "utf8"), { filename: file });
  const { content } = compileScript(descriptor, {
    id: path,
    inlineTemplate: true,
  });
  const code = content
    .replace(
      /^import\s+\{([^}]*)\}\s+from\s+"([^"]+)";?$/gm,
      (_, names, from) =>
        `const {${names.replace(/\s+as\s+/g, ": ")}} = modules[${JSON.stringify(from)}];`,
    )
    .replace(
      /^import\s+(\w+)\s+from\s+"([^"]+)";?$/gm,
      (_, name, from) =>
        `const ${name} = modules[${JSON.stringify(from)}].default;`,
    )
    .replace(/^export default\s*/m, "return ");
  const names = Object.keys(autoImports);
  return new Function("modules", ...names, code)(
    modules,
    ...names.map((name) => autoImports[name]),
  );
}

let app;
afterEach(() => app?.unmount());

/** The summary of drinks ×3 with their mandatory room. */
function mountSummary(props) {
  const updates = [];
  const root = document.createElement("div");
  app = Vue.createApp(componentOf(COMPONENT), {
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
      root.querySelector('[aria-label="Anzahl für Raum: 3"]').textContent.trim(),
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
});
