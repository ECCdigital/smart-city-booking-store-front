// @vitest-environment jsdom
import * as Vue from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n, useI18n } from "vue-i18n";

import de from "~~/i18n/locales/de.json";
import en from "~~/i18n/locales/en.json";
import { compiledComponent } from "./support/compiledComponent.js";

// The quantities of a series in the checkout (ECCdigital/tickets#1725): what
// is chosen in the price summary is shown, checked and sent for every date.
//
// Nuxt is not booted (see vitest.config.ts): the page is compiled with its
// script and the real price summary; the utilities are the real ones, the
// API and the other steps are doubles.

// The page runs as in the browser and without its stylesheets, which
// `compiledComponent` does not provide for.
vi.mock("vue/compiler-sfc", async (importOriginal) => {
  const sfc = await importOriginal();
  return {
    ...sfc,
    parse: (source, options) =>
      sfc.parse(
        source
          .replace(/^import\s+["'][^"']+["'];?$/gm, "")
          .replaceAll("import.meta.client", "true"),
        options,
      ),
  };
});

const UNIT_PRICE = 10;
const DATES = [1, 2, 3].map((day) => ({
  start: Date.UTC(2027, 0, day, 10),
  end: Date.UTC(2027, 0, day, 11),
}));

const appModules = Object.fromEntries(
  Object.entries(
    import.meta.glob(
      ["../app/utils/*.{js,ts}", "../app/composables/checkout/*.{js,ts}"],
      { eager: true },
    ),
  ).flatMap(([file, module]) => {
    const path = file.replace("../app/", "~/");
    return [
      [path, module],
      [path.replace(/\.ts$/, ""), module],
    ];
  }),
);

const silent = { render: () => null };
const double = (setup, props = []) => ({ default: { props, setup } });

const bookable = (id, settings = {}) => ({
  id,
  title: id,
  isScheduleRelated: true,
  groupBooking: { enabled: true },
  checkoutBookableIds: [],
  ...settings,
});
const requires = (bookableId, entry = {}) => ({
  checkoutBookableIds: [{ bookableId, mandatory: true, ...entry }],
});
const offers = (bookableId) => ({
  checkoutBookableIds: [{ bookableId, mandatory: false }],
});

let app;
let root;
let checks;
let completed;

beforeEach(() => {
  sessionStorage.clear();
  window.scrollTo = vi.fn();
  checks = [];
  completed = [];
});
afterEach(() => app?.unmount());

const priceOf = (bookableItems) => {
  const price =
    bookableItems.reduce((sum, { amount }) => sum + amount, 0) * UNIT_PRICE;
  return { userPriceEur: price, userGrossPriceEur: price };
};

/** The checkout of `bookables`, the first the lead. */
async function mountCheckout(bookables, query = {}) {
  const { h } = Vue;
  const api = {
    fetchBookable: async (id) => bookables.find((item) => item.id === id),
    fetchCheckoutPermissions: async () => ({ success: true }),
    validateBookable: async ({ bookableID, amount }) => ({
      success: true,
      data: priceOf([{ bookableId: bookableID, amount }]),
    }),
    validateGroupBookable: async ({ bookableItems, bookingAttempts }) => {
      checks.push(bookableItems);
      return {
        success: true,
        data: {
          attempts: bookingAttempts.map(() => ({
            success: true,
            data: priceOf(bookableItems),
          })),
        },
      };
    },
    completeGroupCheckout: async (payload) => {
      completed.push(payload);
      return { data: { success: false, error: {} } };
    },
  };
  const modules = {
    ...appModules,
    vue: Vue,
    "~/composables/api/useCheckout.js": { useCheckout: () => api },
    "~/composables/api/useTenants.js": {
      useTenants: () => ({
        fetchTenant: async () => ({}),
        fetchTenantPaymentProviders: async () => [],
        fetchTenantUserRoles: async () => [],
      }),
    },
    "~~/stores/auth.js": {
      useAuthStore: () => ({ authChecked: true, isLoggedIn: false }),
    },
    "~/composables/useNotification.js": {
      useNotification: () => ({ error: () => {} }),
    },
    "~/composables/checkout/useCheckoutErrorMessage.js": {
      useCheckoutErrorMessage: () => () => ({ text: "", params: {} }),
    },
    "~/composables/utils/useFormatting.js": {
      useFormatting: () => ({
        formatPrice: (value) => `${value} €`,
        formatDay: String,
        formatTime: String,
      }),
    },
    "~/composables/utils/useBreakpointCheck.js": {
      useBreakpointCheck: () => ({ isGreaterThanLg: Vue.ref(true) }),
    },
    splitpanes: {
      Splitpanes: (_, { slots }) => slots.default?.(),
      Pane: (_, { slots }) => slots.default?.(),
    },
    // The dates of the series.
    "~/components/checkout/InputRecurringTimeSelection.vue": double(
      (_, { emit }) => {
        Vue.onMounted(() => emit("update:attempts", DATES));
        return () => null;
      },
    ),
    "~/components/checkout/AdditionalBookablesSelector.vue": double(
      (props, { emit }) =>
        () =>
          props.items.map(({ item }) =>
            h(
              "button",
              {
                "aria-label": `Wählen: ${item.id}`,
                onClick: () =>
                  emit("update:modelValue", [...props.modelValue, item.id]),
              },
              item.id,
            ),
          ),
      ["items", "modelValue"],
    ),
    "~/components/checkout/CheckoutReviewStep.vue": double(
      (props, { emit }) =>
        () =>
          h(
            "button",
            {
              "aria-label": "Buchen",
              disabled: !props.canSubmit,
              onClick: () => emit("finish"),
            },
            [
              ...props.summary.items.map((item) => item.label),
              ...Object.values(props.groupBookingAttemptStatuses).map(
                (status) => `${status.userPriceEur} €`,
              ),
            ].join(", "),
          ),
      ["summary", "canSubmit", "groupBookingAttemptStatuses"],
    ),
  };
  const { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } =
    Vue;
  const autoImports = {
    computed,
    nextTick,
    onMounted,
    onUnmounted,
    reactive,
    ref,
    watch,
    useI18n,
    definePageMeta: () => {},
    usePageTitle: () => {},
    navigateTo: async () => {},
    useState: (_, init) => Vue.ref(init()),
    useRoute: () => ({
      params: { bookableID: bookables[0].id },
      query: {
        tenantId: "t1",
        start: String(DATES[0].start),
        end: String(DATES[0].end),
        ...query,
      },
      fullPath: "/",
    }),
    useRouter: () => ({ replace: async () => {}, push: async () => {} }),
    useAsyncData: async (_, load) => ({
      data: Vue.ref(await load()),
      error: Vue.ref(null),
      refresh: async () => {},
    }),
  };
  const compiled = (path) => {
    const known = new Proxy(modules, {
      get: (all, name) => all[name] ?? { default: silent },
    });
    return compiledComponent(path, { modules: known, autoImports });
  };
  modules["~/components/checkout/PriceSummaryBar.vue"] = {
    default: compiled("components/checkout/PriceSummaryBar.vue"),
  };
  const page = compiled("pages/checkout/[bookableID].vue");

  root = document.createElement("div");
  app = Vue.createApp({
    render: () => h(Vue.Suspense, null, { default: () => h(page) }),
  });
  app.config.warnHandler = () => {};
  app.use(createI18n({ legacy: false, locale: "de", messages: { de, en } }));
  // The current step, and a button to each of them.
  app.component("AppStepper", {
    props: ["modelValue", "steps"],
    setup:
      (props, { emit, slots }) =>
      () => [
        props.steps.map(({ key }, index) =>
          h("button", {
            "aria-label": `Schritt: ${key}`,
            onClick: () => emit("update:modelValue", index + 1),
          }),
        ),
        slots[`step-${props.steps[props.modelValue - 1].key}`]?.(),
      ],
  });
  app.component("USwitch", {
    props: ["modelValue"],
    setup:
      (props, { emit }) =>
      () =>
        h("button", {
          "aria-label": "Serie",
          onClick: () => emit("update:modelValue", !props.modelValue),
        }),
  });
  app.mount(root);
  await settled(() => input("Anzahl für " + bookables[0].id));
}

const labelled = (label) => root.querySelector(`[aria-label="${label}"]`);
const input = (label) => {
  const element = labelled(label);
  if (!element) throw new Error(`No „${label}“ in: ${root.textContent}`);
  return element;
};

/** Waits for the price check, which starts after a pause. */
const settled = (assertion) => vi.waitFor(assertion, { timeout: 2000 });

async function enter(id, amount) {
  const field = input(`Anzahl für ${id}`);
  field.value = String(amount);
  field.dispatchEvent(new Event("change"));
  await Vue.nextTick();
}

async function switchSeries() {
  input("Serie").click();
  await Vue.nextTick();
}

const lastCheck = () =>
  Object.fromEntries(
    (checks.at(-1) ?? []).map(({ bookableId, amount }) => [bookableId, amount]),
  );

describe("the quantities of a series in the checkout", () => {
  it("are shown, checked and sent for every date", async () => {
    await mountCheckout([
      bookable("Raum", requires("Stühle", { freeAmount: true })),
      bookable("Stühle"),
    ]);
    await switchSeries();
    await settled(() =>
      expect(root.textContent).toContain(
        "Raum + Stühle – Serie mit 3 Terminen",
      ),
    );

    await enter("Stühle", 4);

    await settled(() =>
      expect(root.textContent).toContain(
        "Raum + 4 × Stühle – Serie mit 3 Terminen",
      ),
    );
    expect(root.textContent).toContain("150 €");
    expect(lastCheck()).toEqual({ Raum: 1, Stühle: 4 });

    input("Schritt: confirm").click();
    await settled(() => expect(input("Buchen").disabled).toBe(false));
    expect(input("Buchen").textContent).toBe(
      "Raum + 4 × Stühle – Serie mit 3 Terminen, 50 €, 50 €, 50 €",
    );
    input("Buchen").click();
    await settled(() => expect(completed).toHaveLength(1));
    expect(completed[0].bookableItems).toEqual([
      { bookableId: "Raum", amount: 1 },
      { bookableId: "Stühle", amount: 4 },
    ]);
    expect(completed[0].bookingAttempts).toHaveLength(3);
  });

  it("let a synchronous add-on follow, capped at its limit", async () => {
    await mountCheckout(
      [
        bookable("Raum", requires("Reinigung")),
        bookable("Reinigung", { maxAmountPerBooking: 3 }),
      ],
      { amount: "3" },
    );
    await switchSeries();
    await settled(() => expect(lastCheck()).toEqual({ Raum: 3, Reinigung: 3 }));
    expect(root.textContent).toContain("Anzahl richtet sich nach: Raum");
    expect(labelled("Anzahl für Reinigung")).toBe(null);
    expect(input("Anzahl erhöhen: Raum").disabled).toBe(true);

    await enter("Raum", 2);

    await settled(() => expect(lastCheck()).toEqual({ Raum: 2, Reinigung: 2 }));
    expect(input("Anzahl für Reinigung: 2").textContent.trim()).toBe("2");
  });

  it("give the lead offer its own back once it follows none", async () => {
    await mountCheckout(
      [
        bookable("Raum", offers("Getränke")),
        bookable("Getränke", requires("Raum")),
      ],
      { amount: "5" },
    );
    await switchSeries();
    input("Wählen: Getränke").click();
    await settled(() =>
      expect(root.textContent).toContain("Anzahl richtet sich nach: Getränke"),
    );

    await enter("Getränke", 10);
    await settled(() =>
      expect(lastCheck()).toEqual({ Raum: 10, Getränke: 10 }),
    );

    await enter("Getränke", 0);
    await settled(() => expect(lastCheck()).toEqual({ Raum: 5 }));
    expect(input("Anzahl für Raum").value).toBe("5");
  });

  it("stay when the series is switched off", async () => {
    await mountCheckout([bookable("Raum")], { amount: "2" });
    await switchSeries();
    await settled(() => expect(lastCheck()).toEqual({ Raum: 2 }));

    await enter("Raum", 3);
    await settled(() => expect(lastCheck()).toEqual({ Raum: 3 }));
    await switchSeries();

    await settled(() => expect(input("Anzahl für Raum").value).toBe("3"));
    expect(root.textContent).not.toContain("Anzahl je Termin");
  });
});
