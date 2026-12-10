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
import { organizerNameOf } from "~/utils/eventPeople.js";

// The result card, the result strip and the detail page of an event name its
// organiser („Veranstalter: Stadtbibliothek“) only when it has a name
// (ECCdigital/tickets#1621). An event without an organiser still renders.
//
// Nuxt is not booted (see vitest.config.ts): only a component's template is
// compiled and rendered, with i18n and the state its script would provide.

/** The template of a component under `app/`, compiled to a render function. */
function renderFunctionOf(path) {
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

/**
 * The text of a component's template, rendered in German, its pieces joined
 * by a space as the separate elements read.
 */
async function textOf(path, state) {
  const app = Vue.createSSRApp({
    render: renderFunctionOf(path),
    setup: () => state,
  });
  app.use(createI18n({ legacy: false, locale: "de", messages: { de, en } }));
  // Child components are not under test and stay unknown elements; a name
  // the template reads but the state lacks means the state no longer matches
  // the component.
  const missing = [];
  app.config.warnHandler = (message) => {
    if (message.includes("was accessed during render")) {
      missing.push(message);
    }
  };
  const html = await renderToString(app, {});
  expect(missing).toEqual([]);
  const { document } = new JSDOM(html).window;
  const walker = document.createTreeWalker(document.body, 4); // text nodes
  const pieces = [];
  while (walker.nextNode()) pieces.push(walker.currentNode.textContent);
  return pieces.join(" ").replace(/\s+/g, " ").trim();
}

function eventWith(eventOrganizer) {
  return {
    id: "lesung",
    tenantId: "rp43",
    information: { name: "Lesung am Abend", teaserText: "", flags: [] },
    attendees: { free: true, needsRegistration: true },
    tickets: [],
    ...(eventOrganizer === undefined ? {} : { eventOrganizer }),
  };
}

function card(event) {
  return textOf("components/search/ResultCardEventContent.vue", {
    event,
    organizerName: organizerNameOf(event),
    detailsTo: null,
    isNotSuitable: false,
    mapDetailMode: false,
    openTicketOptions: false,
    getTenantName: () => "Testmandant",
    htmlTeaserText: "",
    hasLongTitle: false,
  });
}

function strip(event) {
  return textOf("components/search/ResultStripEventContent.vue", {
    event,
    organizerName: organizerNameOf(event),
    mapMode: false,
    mapListMode: false,
    isNotBookable: false,
    isNotSuitable: false,
    getTenantName: () => "Testmandant",
    htmlTeaserText: "",
    hasTeaserText: false,
    hasLongTitle: false,
    hasFlags: false,
    openDetails: () => {},
  });
}

function detailPage(item) {
  return textOf("components/detailsArea/DetailsAreaDescriptionBlock.vue", {
    item,
    isEvent: true,
    organizerName: organizerNameOf(item),
    htmlDescription: "<p>Eine Lesung.</p>",
    hasDescription: true,
    title: item.information.name,
    showFullDescription: false,
    isTitleClamped: false,
  });
}

describe.each([
  ["the result card", card],
  ["the result strip", strip],
  ["the detail page", detailPage],
])("the organiser on %s", (_, render) => {
  it("names the organiser", async () => {
    const text = await render(eventWith({ name: "Stadtbibliothek" }));

    expect(text).toContain("Veranstalter: Stadtbibliothek");
  });

  it.each([
    ["an empty name", { name: "" }],
    ["a name of spaces", { name: "  " }],
    ["no name", {}],
    ["no organiser", undefined],
  ])("is left out with %s", async (_, eventOrganizer) => {
    const text = await render(eventWith(eventOrganizer));

    expect(text).toContain("Lesung");
    expect(text).not.toContain("Veranstalter:");
  });
});
