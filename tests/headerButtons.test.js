import { readFileSync } from "node:fs";
import { join } from "node:path";

import * as Vue from "vue";
import { compileScript, parse } from "vue/compiler-sfc";
import { renderToString } from "vue/server-renderer";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { createI18n, useI18n } from "vue-i18n";

import * as addressKey from "~/utils/addressKey.js";
import de from "~~/i18n/locales/de.json";
import en from "~~/i18n/locales/en.json";

// The buttons at the top right of the header have an accessible name on every
// screen (ECCdigital/tickets#1620). Below `md` only their icon shows, so the
// name has to stay in the tree for screen readers instead of being hidden.
//
// Nuxt is not booted (see vitest.config.ts): each component is compiled with
// its script, its imports come from `modules` and Nuxt's auto-imports are
// handed in, then it is rendered on the server and read with jsdom.

/** The state each test sets up by hand. */
const state = { displayName: "", wide: true };

const modules = {
  vue: Vue,
  "~~/stores/auth.js": {
    useAuthStore: () => ({
      isLoggedIn: false,
      permissions: {},
      displayName: state.displayName,
    }),
  },
  "~~/stores/instance.js": {
    useInstanceStore: () => ({ usesDigitalKeys: false }),
  },
  "~/utils/addressKey.js": addressKey,
  "~/utils/authEntryFlow": { adminEntry: () => null },
  "~/composables/utils/useBreakpointCheck": {
    useBreakpointCheck: () => ({
      isGreaterThanSm: Vue.computed(() => state.wide),
    }),
  },
  // Rendered signed out, so the dropdowns never show inside the actions.
  "~/components/UserDropdown.vue": { default: {} },
  "~/components/BookingsDropdown.vue": { default: {} },
};

const autoImports = {
  computed: Vue.computed,
  useI18n,
  useTenantRoute: () => ({ tenantTo: (to) => to }),
  useRoute: () => ({ path: "/", fullPath: "/", query: {} }),
  useRouter: () => ({ push: () => {} }),
  useRuntimeConfig: () => ({ public: { adminBaseUrl: "" } }),
  useNotification: () => ({ success: () => {}, error: () => {} }),
  navigateTo: () => {},
};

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

// Nuxt UI is not under test. A button renders a plain <button> with its slot
// or label, a dropdown its trigger. The user renders as Nuxt UI's `User.vue`
// does: an avatar with only an icon (no text, no alt), then the name in a <p>
// with the classes of `ui.name`.
const stubs = {
  UDropdownMenu: {
    setup:
      (_, { slots }) =>
      () =>
        slots.default?.(),
  },
  UButton: {
    inheritAttrs: false,
    props: ["label", "icon"],
    setup:
      (props, { attrs, slots }) =>
      () =>
        Vue.h("button", attrs, slots.default?.() ?? props.label),
  },
  UUser: {
    props: ["name", "avatar", "ui"],
    setup: (props) => () =>
      Vue.h("div", [
        Vue.h("span", { "data-slot": "avatar" }),
        Vue.h("div", [Vue.h("p", { class: props.ui?.name }, props.name)]),
      ]),
  },
};

/** The buttons of a component, rendered in `locale`. */
async function buttonsOf(path, locale) {
  const app = Vue.createSSRApp(componentOf(path));
  app.use(createI18n({ legacy: false, locale, messages: { de, en } }));
  for (const [name, component] of Object.entries(stubs)) {
    app.component(name, component);
  }
  const html = await renderToString(app);
  const { document } = new JSDOM(html).window;
  return [...document.querySelectorAll("button")];
}

/** Taken out of the accessibility tree on every screen width. */
function isRemoved(element) {
  return (
    element.hasAttribute("hidden") ||
    element.getAttribute("aria-hidden") === "true" ||
    element.classList.contains("hidden") ||
    element.style?.display === "none"
  );
}

/**
 * The accessible name of a button, as a screen reader would read it:
 * `aria-label`, else the text of what is not removed from the tree.
 */
function accessibleName(button) {
  const label = button.getAttribute("aria-label")?.trim();
  if (label) {
    return label;
  }
  const textOf = (node) => {
    if (node.nodeType === node.TEXT_NODE) {
      return node.textContent;
    }
    if (node.nodeType !== node.ELEMENT_NODE || isRemoved(node)) {
      return "";
    }
    return [...node.childNodes].map(textOf).join(" ");
  };
  return textOf(button).replace(/\s+/g, " ").trim();
}

/** The element showing the name in a button, by its text. */
function nameElementOf(button, name) {
  return [...button.querySelectorAll("p")].find(
    (element) => element.textContent.trim() === name,
  );
}

describe("„Meine Buchungen“ in the header", () => {
  it.each([
    ["de", "Meine Buchungen"],
    ["en", "My bookings"],
  ])("has the accessible name of the page (%s)", async (locale, name) => {
    const [button] = await buttonsOf("components/BookingsDropdown.vue", locale);

    expect(accessibleName(button)).toBe(name);
  });

  it("hides the name below md only visually and shows it from md on", async () => {
    const [button] = await buttonsOf("components/BookingsDropdown.vue", "de");
    const classes = nameElementOf(button, "Meine Buchungen").classList;

    expect(classes).toContain("sr-only");
    expect(classes).toContain("md:not-sr-only");
    expect(classes).toContain("md:inline");
    expect(classes).not.toContain("hidden");
  });
});

describe("the account menu in the header", () => {
  it("has the display name as accessible name", async () => {
    state.displayName = "Erika Muster";

    const [button] = await buttonsOf("components/UserDropdown.vue", "de");

    expect(accessibleName(button)).toBe("Erika Muster");
  });

  it("hides the name below md only visually and shows it from md on", async () => {
    state.displayName = "Erika Muster";

    const [button] = await buttonsOf("components/UserDropdown.vue", "de");
    const classes = nameElementOf(button, "Erika Muster").classList;

    expect(classes).toContain("sr-only");
    expect(classes).toContain("md:not-sr-only");
    expect(classes).toContain("md:inline");
    expect(classes).not.toContain("hidden");
  });
});

describe("„Anmelden“ in the header", () => {
  it.each([
    ["de", "Anmelden"],
    ["en", "Login"],
  ])(
    "has its accessible name below sm, where only the icon shows (%s)",
    async (locale, name) => {
      state.wide = false;

      const [button] = await buttonsOf(
        "components/navigation/AuthActions.vue",
        locale,
      );

      expect(accessibleName(button)).toBe(name);
    },
  );

  it("keeps its visible label from sm on", async () => {
    state.wide = true;

    const [login] = await buttonsOf(
      "components/navigation/AuthActions.vue",
      "de",
    );

    expect(login.textContent.trim()).toBe("Anmelden");
    expect(accessibleName(login)).toBe("Anmelden");
  });
});
