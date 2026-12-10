import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import * as Vue from "vue";
import { compileTemplate, parse } from "vue/compiler-sfc";
import { renderToString } from "vue/server-renderer";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "~~/i18n/locales/de.json";
import en from "~~/i18n/locales/en.json";
import { isFlatRate } from "~/utils/startedHours.js";

// A flat rate is the price of the whole booking, so its entry in
// „Preisinformationen“ carries „Pauschalpreis“, also where its category holds
// only on some weekdays or for an interval (ECCdigital/tickets#1619).
//
// Nuxt is not booted (see vitest.config.ts): only the component's template is
// compiled and rendered, with i18n and the state its script would provide.

const PATH = "components/bookables/BookablePriceInformation.vue";

/** The template of the component, compiled to a render function. */
function renderFunction() {
  const file = fileURLToPath(new URL(`../app/${PATH}`, import.meta.url));
  const { descriptor } = parse(readFileSync(file, "utf8"), { filename: file });
  const { code } = compileTemplate({
    source: descriptor.template.content,
    filename: file,
    id: PATH,
    compilerOptions: { mode: "function" },
  });
  return new Function("Vue", code)(Vue);
}

// Nuxt UI is not under test: a tooltip renders its trigger and keeps its text
// in an attribute, a badge a plain <span> with its content.
const stubs = {
  UTooltip: {
    props: ["text"],
    setup:
      (props, { slots }) =>
      () =>
        Vue.h("span", { "data-tooltip": props.text }, slots.default?.()),
  },
  UBadge: {
    setup:
      (_, { slots }) =>
      () =>
        Vue.h("span", { "data-test": "badge" }, slots.default?.()),
  },
  UAlert: { setup: () => () => null },
};

const WEEKDAYS = [
  "Sonntag",
  "Montag",
  "Dienstag",
  "Mittwoch",
  "Donnerstag",
  "Freitag",
  "Samstag",
];

/** What the component's script provides for `item`, in German. */
function stateFor(item) {
  const unit = { "per-hour": "Std.", "per-day": "Tag(e)" }[item.priceType];
  return {
    item,
    compact: true,
    isScrollable: false,
    SCROLL_AREA_CLASSES: "",
    FLAT_RATE_UI: {},
    t: (key) => key,
    relevantPriceCategories: item.priceCategories,
    isExternalCategory: (category) => category.external === true,
    getExternalUnitLabel: (value) => value,
    hasPriceConditions: (category) =>
      category.weekdays.length > 0 ||
      !!category.interval.start ||
      !!category.interval.end ||
      isFlatRate(item, category),
    isFlatRate,
    getGrossPrice: (price) => `${price.toFixed(2).replace(".", ",")} €`,
    getUnit: () => unit,
    getInterval: (start, end) =>
      start && end ? `${start} - ${end} ${unit}` : `ab ${start} ${unit}`,
    getWeekdayName: (day) => WEEKDAYS[day],
    fixedPriceHint: "Dieser Preis gilt unabhängig von der gebuchten Dauer.",
    startedHoursHint: "",
    holidayHint: "",
    forFreeHint: "",
  };
}

/** The text of each price entry, and whether it has the flat rate badge. */
async function entriesOf(item) {
  const app = Vue.createSSRApp({
    render: renderFunction(),
    setup: () => stateFor(item),
  });
  app.use(createI18n({ legacy: false, locale: "de", messages: { de, en } }));
  for (const [name, component] of Object.entries(stubs)) {
    app.component(name, component);
  }
  // A name the template reads but the state lacks means the state no longer
  // matches the component.
  const missing = [];
  app.config.warnHandler = (message) => {
    if (message.includes("was accessed during render")) {
      missing.push(message);
    }
  };
  const html = await renderToString(app, {});
  expect(missing).toEqual([]);
  const { document, NodeFilter } = new JSDOM(html).window;
  return [...document.querySelectorAll("div.flex.content-center")].map(
    (entry) => ({
      text: textsOf(document, NodeFilter, entry).join(" "),
      tooltip:
        entry.querySelector("[data-tooltip]")?.getAttribute("data-tooltip") ??
        null,
    }),
  );
}

/** The texts within `element`, each trimmed and with its spaces collapsed. */
function textsOf(document, NodeFilter, element) {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const texts = [];
  while (walker.nextNode()) {
    const text = walker.currentNode.textContent.replace(/\s+/g, " ").trim();
    if (text) texts.push(text);
  }
  return texts;
}

function category(overrides = {}) {
  return {
    priceEur: 50,
    fixedPrice: false,
    weekdays: [],
    interval: { start: null, end: null },
    holidays: [],
    ...overrides,
  };
}

function bookable(priceType, ...priceCategories) {
  return { priceType, priceCategories };
}

const MONDAY_TO_FRIDAY = [1, 2, 3, 4, 5];

describe("flat rates in the price information", () => {
  it("labels a flat rate on weekdays as „Pauschalpreis“, without a unit", async () => {
    const [entry] = await entriesOf(
      bookable(
        "per-hour",
        category({ fixedPrice: true, weekdays: MONDAY_TO_FRIDAY }),
        category({ priceEur: 10 }),
      ),
    );

    expect(entry.text).toBe(
      "Montag Dienstag Mittwoch Donnerstag Freitag Pauschalpreis 50,00 €",
    );
    expect(entry.tooltip).toBe(
      "Dieser Preis gilt unabhängig von der gebuchten Dauer.",
    );
  });

  it("labels a flat rate for an interval as „Pauschalpreis“, without a unit", async () => {
    const [entry] = await entriesOf(
      bookable(
        "per-hour",
        category({ fixedPrice: true, interval: { start: 3, end: null } }),
        category({ priceEur: 10 }),
      ),
    );

    expect(entry.text).toBe("ab 3 Std. Pauschalpreis 50,00 €");
  });

  it("labels a flat rate without conditions as „Pauschalpreis“", async () => {
    const [entry] = await entriesOf(
      bookable("per-hour", category({ fixedPrice: true }), category()),
    );

    expect(entry.text).toBe("Pauschalpreis 50,00 €");
  });

  it("gives a day price with a fixed price its unit and no label", async () => {
    const [entry] = await entriesOf(
      bookable(
        "per-day",
        category({ fixedPrice: true, weekdays: MONDAY_TO_FRIDAY }),
        category(),
      ),
    );

    expect(entry.text).toBe(
      "Montag Dienstag Mittwoch Donnerstag Freitag 50,00 € / Tag(e)",
    );
  });

  it("gives a price without a fixed price its unit and no label", async () => {
    const [entry] = await entriesOf(
      bookable(
        "per-hour",
        category({ weekdays: MONDAY_TO_FRIDAY }),
        category({ priceEur: 10 }),
      ),
    );

    expect(entry.text).toBe(
      "Montag Dienstag Mittwoch Donnerstag Freitag 50,00 € / Std.",
    );
  });
});
