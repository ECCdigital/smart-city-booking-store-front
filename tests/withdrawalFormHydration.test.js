// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";

import * as Vue from "vue";
import { compileScript, parse } from "vue/compiler-sfc";
import { renderToString } from "vue/server-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createI18n, useI18n } from "vue-i18n";

import * as bookingWithdrawal from "~/utils/bookingWithdrawal.js";
import * as formErrorUi from "~/utils/formErrorUi.js";
import * as iban from "~/utils/iban.js";
import de from "~~/i18n/locales/de.json";

// „Widerruf absenden“ after the link from the booking mail
// (ECCdigital/tickets#1674): the page comes from the server and is hydrated,
// and `useId()` may count differently on the two sides. Hydration then gives
// the form the client's id and leaves the button the server's.
//
// Nuxt is not booted (see vitest.config.ts): the component is compiled with
// its script, its imports come from `modules` and Nuxt's auto-imports are
// handed in, so the click runs the component's own code.

const COMPONENT = "components/withdrawal/WithdrawalRequestForm.vue";

const requestWithdrawal = vi.fn(async () => null);
const auth = { isLoggedIn: false };

const modules = {
  vue: Vue,
  "~/composables/api/useBookings.js": {
    useBookings: () => ({ requestWithdrawal }),
  },
  "~/composables/utils/useFormatting.js": {
    useFormatting: () => ({
      formatDateRange: () => "20.12.2026, 18:00 – 20:00",
      formatPrice: (amount) => `${amount} €`,
    }),
  },
  "~/utils/bookingWithdrawal.js": bookingWithdrawal,
  "~/utils/formErrorUi.js": formErrorUi,
  "~/utils/iban.js": iban,
  "~~/stores/auth.js": { useAuthStore: () => auth },
};

const autoImports = {
  computed: Vue.computed,
  nextTick: Vue.nextTick,
  reactive: Vue.reactive,
  ref: Vue.ref,
  useI18n,
  useId: Vue.useId,
  watch: Vue.watch,
};

/** The component as an object, its imports taken from `modules`. */
function componentOf(path) {
  const file = join(import.meta.dirname, "../app", path);
  const { descriptor } = parse(readFileSync(file, "utf8"), { filename: file });
  const { content } = compileScript(descriptor, { id: path, inlineTemplate: true });
  const code = content
    .replace(
      /^import\s+\{([^}]*)\}\s+from\s+"([^"]+)";?$/gm,
      (_, names, from) =>
        `const {${names.replace(/\s+as\s+/g, ": ")}} = modules[${JSON.stringify(from)}];`,
    )
    .replace(/^export default\s*/m, "return ");
  const names = Object.keys(autoImports);
  return new Function("modules", ...names, code)(
    modules,
    ...names.map((name) => autoImports[name]),
  );
}

// Like Nuxt UI, the stubs spread what they are given onto their element, and
// hydration leaves such attributes as the server rendered them.
const field = (tag) => ({
  inheritAttrs: false,
  setup: (_, { attrs }) => () => Vue.h(tag, { id: attrs.id }),
});
const stubs = {
  UIcon: { setup: () => () => Vue.h("span") },
  UAlert: { props: ["title"], setup: (props) => () => Vue.h("p", props.title) },
  UButton: {
    inheritAttrs: false,
    props: ["to", "loading", "block", "icon", "color", "variant"],
    setup: (props, { attrs, slots }) => () =>
      Vue.h(props.to ? "a" : "button", attrs, slots.default?.()),
  },
  UFormField: {
    inheritAttrs: false,
    props: ["error"],
    setup: (props, { slots }) => () =>
      Vue.h("div", [slots.default?.(), props.error && Vue.h("p", props.error)]),
  },
  URadioGroup: {
    inheritAttrs: false,
    props: ["items"],
    setup: (props, { attrs }) => () =>
      Vue.h(
        "div",
        { id: attrs.id },
        props.items.map(({ value }) =>
          Vue.h("button", { type: "button", role: "radio", value }),
        ),
      ),
  },
  UInput: field("input"),
  UCheckbox: field("input"),
  UTextarea: field("textarea"),
};

const UNPAID = {
  booking: {
    id: "HPUB-HSRM",
    tenantId: "tenant-1",
    title: "Saal",
    bookableTitles: ["Saal"],
    timeBegin: Date.UTC(2026, 11, 20, 17),
    timeEnd: Date.UTC(2026, 11, 20, 19),
  },
  tenantName: "Musterstadt",
  group: null,
  paid: false,
  amountEur: null,
  withdrawalOffered: true,
  openRequest: null,
};
const PAID = { ...UNPAID, paid: true, amountEur: 20 };
const SERIES_DATE = {
  ...UNPAID,
  booking: { ...UNPAID.booking, id: "YFEB-YTFQ" },
  group: {
    id: "series-1",
    bookingCount: 3,
    withdrawableCount: 3,
    paid: false,
    paidCount: 0,
    amountEur: null,
  },
};

const mounted = [];

function appOf(create, props, idPrefix) {
  const app = create(componentOf(COMPONENT), props);
  app.use(createI18n({ legacy: false, locale: "de", messages: { de } }));
  for (const [name, component] of Object.entries(stubs)) {
    app.component(name, component);
  }
  app.config.idPrefix = idPrefix;
  // The ids differ on purpose.
  app.config.warnHandler = (message) => {
    if (!message.startsWith("Hydration")) throw new Error(message);
  };
  return app;
}

function mountIn(root, app) {
  document.body.append(root);
  app.mount(root);
  mounted.push(() => {
    app.unmount();
    root.remove();
  });
  return root;
}

/** The form after a full page load: rendered on the server, then hydrated. */
async function openFromLink(props) {
  const root = document.createElement("div");
  root.innerHTML = await renderToString(appOf(Vue.createSSRApp, props, "server"));
  return mountIn(root, appOf(Vue.createSSRApp, props, "client"));
}

/** The form after a navigation within the app: rendered in the browser only. */
function openInApp(props) {
  return mountIn(
    document.createElement("div"),
    appOf(Vue.createApp, props, "client"),
  );
}

const submitButtonOf = (root) => root.querySelector('button[type="submit"]');

afterEach(() => {
  mounted.splice(0).forEach((unmount) => unmount());
  requestWithdrawal.mockClear();
  auth.isLoggedIn = false;
});

describe("„Widerruf absenden“ after the link from the mail", () => {
  it("sends a guest's withdrawal with the token, once", async () => {
    const root = await openFromLink({ details: UNPAID, token: "signed" });

    submitButtonOf(root).click();

    expect(requestWithdrawal).toHaveBeenCalledTimes(1);
    expect(requestWithdrawal).toHaveBeenCalledWith("tenant-1", "HPUB-HSRM", {
      token: "signed",
    });
  });

  it("sends the one date of a series for a signed-in person", async () => {
    auth.isLoggedIn = true;
    const root = await openFromLink({ details: SERIES_DATE });

    submitButtonOf(root).click();

    // „Nur diesen Termin“ is preselected; only the whole series names a scope.
    expect(requestWithdrawal).toHaveBeenCalledTimes(1);
    expect(requestWithdrawal).toHaveBeenCalledWith("tenant-1", "YFEB-YTFQ", {});
  });

  it("belongs to the form and is described by its hint", async () => {
    const root = await openFromLink({ details: UNPAID, token: "signed" });

    const button = submitButtonOf(root);
    const hint = document.getElementById(button.getAttribute("aria-describedby"));
    expect(button.form).toBe(root.querySelector("form"));
    expect(hint?.textContent.trim()).toBe(de.booking.withdrawal.form.submitHint);
  });

  it("shows what is missing and focuses it instead of sending", async () => {
    const root = await openFromLink({ details: PAID, token: "signed" });

    submitButtonOf(root).click();
    await Vue.nextTick();
    await Vue.nextTick();

    expect(requestWithdrawal).not.toHaveBeenCalled();
    expect(root.textContent).toContain(
      de.booking.withdrawal.form.refundMethodRequired,
    );
    expect(document.activeElement).toBe(root.querySelector('[role="radio"]'));
  });
});

describe("„Widerruf absenden“ after a navigation within the app", () => {
  it("sends the withdrawal once", () => {
    const root = openInApp({ details: UNPAID, token: "signed" });

    submitButtonOf(root).click();

    expect(requestWithdrawal).toHaveBeenCalledTimes(1);
  });
});

// A free booking is unpaid too, but there is nothing to pay
// (ECCdigital/tickets#1777): the card names it „Kostenfrei“ and says nothing
// of a payment. The details come from the backend's answer.
describe("the payment state on the card", () => {
  const FORM = de.booking.withdrawal.form;
  const answerOf = (priceEur, overrides = {}) => ({
    ...UNPAID,
    booking: { ...UNPAID.booking, priceEur },
    ...overrides,
  });
  const cardOf = (answer) =>
    openInApp({ details: bookingWithdrawal.readWithdrawalForm(answer) })
      .textContent;

  it("names a booking with a price of 0 free, without a hint on the payment", () => {
    const card = cardOf(answerOf(0));

    expect(card).toContain(de.booking.payment.free);
    expect(card).not.toContain(FORM.unpaidTitle);
    expect(card).not.toContain(FORM.nothingPaid);
    expect(card).not.toContain(FORM.paidTitleNoAmount);
  });

  it("names a paid booking paid, as before", () => {
    const card = cardOf(answerOf(20, { paid: true, amountEur: 20 }));

    expect(card).toContain("Bezahlt: 20 €");
    expect(card).toContain(FORM.paidText);
    expect(card).not.toContain(de.booking.payment.free);
  });

  it("names an unpaid booking with a price not paid yet, as before", () => {
    const card = cardOf(answerOf(20));

    expect(card).toContain(FORM.unpaidTitle);
    expect(card).toContain(FORM.nothingPaid);
    expect(card).not.toContain(de.booking.payment.free);
  });

  it("does not name a booking free whose price it does not know", () => {
    const card = cardOf(answerOf(undefined));

    expect(card).toContain(FORM.unpaidTitle);
    expect(card).not.toContain(de.booking.payment.free);
  });
});
