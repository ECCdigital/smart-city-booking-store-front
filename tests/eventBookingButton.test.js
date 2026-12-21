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

// The button that books an event speaks the language of the storefront
// (ECCdigital/tickets#1775).
//
// Nuxt is not booted (see vitest.config.ts): only the component's template is
// compiled and rendered, with i18n and the state its script would provide.

const path = "components/events/EventBookingButton.vue";

/** The template of the component, compiled to a render function. */
function renderFunction() {
  const file = fileURLToPath(new URL(`../app/${path}`, import.meta.url));
  const { descriptor } = parse(readFileSync(file, "utf8"), { filename: file });
  const { code } = compileTemplate({
    source: descriptor.template.content,
    filename: file,
    id: path,
    compilerOptions: { mode: "function" },
  });
  return new Function("Vue", code)(Vue);
}

// Nuxt UI and the ticket dialog are not under test: a tooltip renders its
// trigger, a button a plain <button> with its label as text.
const stubs = {
  UTooltip: { setup: (_, { slots }) => () => slots.default?.() },
  UButton: {
    props: ["label"],
    setup: (props) => () => Vue.h("button", props.label),
  },
};

/** The label of the booking button, rendered in `locale`. */
async function bookingButtonLabel(locale, { isDirectConnection }) {
  const app = Vue.createSSRApp({
    render: renderFunction(),
    setup: () => ({
      event: {
        attendees: { needsRegistration: true, publicEvent: true },
        tickets: [{ id: "ticket-1" }],
      },
      isDirectConnection,
      bookingDisabled: false,
      tooltipText: "",
      openTicketOptions: false,
      isPrivateEvent: false,
      goToTicketOptions: () => {},
    }),
  });
  app.use(createI18n({ legacy: false, locale, messages: { de, en } }));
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
  const { document } = new JSDOM(html).window;
  return document.querySelector("button").textContent;
}

describe("the button that books an event", () => {
  it.each([
    ["en", true, "Book now"],
    ["en", false, "Book"],
    ["de", true, "Jetzt buchen"],
    ["de", false, "Buchen"],
  ])("reads in %s with direct booking %s: %s", async (locale, isDirectConnection, label) => {
    expect(await bookingButtonLabel(locale, { isDirectConnection })).toBe(label);
  });
});
