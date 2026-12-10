// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";

import * as Vue from "vue";
import { compileTemplate, parse } from "vue/compiler-sfc";
import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "~~/i18n/locales/de.json";
import en from "~~/i18n/locales/en.json";
import { proofPageLink } from "~/utils/customerUploads.js";

// The page „Buchungsstatus“ names the proofs due before the release: at a
// booking of the person signed in with „Jetzt einreichen“, otherwise with
// the mail, never with the signed link.
//
// Nuxt is not booted (see vitest.config.ts): the component's template is
// compiled and mounted with the state its script would provide.

const COMPONENT = "components/checkout/ReleaseProofsHint.vue";

const FIELDS = [
  { id: "id", label: "Personalausweis", required: true },
  { id: "club", label: "Vereinsnachweis", required: false },
];

function renderFunctionOf(path) {
  const file = join(import.meta.dirname, "../app", path);
  const { descriptor } = parse(readFileSync(file, "utf8"), { filename: file });
  const { code } = compileTemplate({
    source: descriptor.template.content,
    filename: file,
    id: path,
    compilerOptions: { mode: "function" },
  });
  return new Function("Vue", code)(Vue);
}

// A button with `to` is a link to that place.
const stubs = {
  UIcon: { setup: () => () => Vue.h("span") },
  UButton: {
    props: ["to"],
    setup: (props, { slots }) => () =>
      Vue.h(
        "a",
        {
          href: `${props.to.path}?${new URLSearchParams(props.to.query)}`,
        },
        slots.default?.(),
      ),
  },
};

function mountHint(locale, { bookingId = "B1", fields = FIELDS } = {}) {
  const i18n = createI18n({ legacy: false, locale, messages: { de, en } });
  const state = {
    t: i18n.global.t,
    fields,
    headingId: "hint-heading",
    canSubmit: !!bookingId,
    texts: fields.some((field) => field.required) ? "required" : "optionalOnly",
    link: proofPageLink(bookingId),
  };
  const app = Vue.createApp({
    render: renderFunctionOf(COMPONENT),
    setup: () => state,
  });
  app.use(i18n);
  for (const [name, component] of Object.entries(stubs)) {
    app.component(name, component);
  }
  const missing = [];
  app.config.warnHandler = (message) => {
    if (message.includes("was accessed during render")) {
      missing.push(message);
    }
  };
  const root = document.createElement("div");
  app.mount(root);
  expect(missing).toEqual([]);
  return root;
}

const textOf = (element) => element.textContent.replace(/\s+/g, " ").trim();

describe("the hint on the proofs due before the release", () => {
  it("is a section named by its heading", () => {
    const root = mountHint("de");

    const section = root.querySelector("section");
    const heading = root.querySelector("h2");
    expect(section.getAttribute("aria-labelledby")).toBe(heading.id);
    expect(textOf(heading)).toBe("Für die Freigabe werden Nachweise benötigt");
  });

  it("names each field, the optional ones marked in text", () => {
    const root = mountHint("de");

    const items = [...root.querySelectorAll("li")].map(textOf);
    expect(items).toEqual(["Personalausweis", "Vereinsnachweis (optional)"]);
  });

  it("leads a signed-in person to „Nachweise einreichen“ at the booking", () => {
    const root = mountHint("de");

    const link = root.querySelector("a");
    expect(link.getAttribute("href")).toBe("/account/proofs?booking=B1");
    expect(textOf(link)).toBe("Jetzt einreichen");
    expect(textOf(root)).not.toContain("E-Mail");
  });

  it("points a guest to the mail, without a button or a signed link", () => {
    const root = mountHint("de", { bookingId: "" });

    expect(root.querySelector("a")).toBeNull();
    expect(root.innerHTML).not.toContain("link=");
    expect(textOf(root)).toContain(
      "Den Link zum Einreichen der Nachweise erhalten Sie per E-Mail.",
    );
  });

  it("asks without „benötigt“ where every field is optional", () => {
    const root = mountHint("de", { fields: [FIELDS[1]] });

    expect(textOf(root.querySelector("h2"))).toBe("Nachweise zu Ihrer Buchung");
    expect(textOf(root)).not.toContain("benötigt");
    expect(textOf(root.querySelector("li"))).toBe("Vereinsnachweis (optional)");
  });

  it("renders nothing without fields", () => {
    const root = mountHint("de", { fields: [] });

    expect(root.querySelector("section")).toBeNull();
  });

  it("speaks English too", () => {
    const root = mountHint("en", { bookingId: "" });

    expect(textOf(root.querySelector("h2"))).toBe("Proofs needed for approval");
    expect(textOf(root)).toContain(
      "You will receive the link to submit the proofs by email.",
    );
  });
});
