// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";

import ts from "typescript";
import * as Vue from "vue";
import { compileScript, parse } from "vue/compiler-sfc";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createI18n, useI18n } from "vue-i18n";

import { useRateLimitNotice } from "~/composables/auth/useRateLimitNotice";
import { addressBlacklistedRefusalOf } from "~/utils/checkoutErrors.js";
import de from "~~/i18n/locales/de.json";

// The sign-in by card, refused (ECCdigital/tickets#1511): a rate limit names
// the wait like the login page does, any other refusal stays in the form.
//
// Nuxt is not booted (see vitest.config.ts): the page and its card are
// compiled with their scripts, their imports come from `modules` and Nuxt's
// auto-imports are globals, so the submit runs the components' own code.

const cardLogin = vi.fn();
const notification = { success: vi.fn(), error: vi.fn() };
const empty = { setup: () => () => null };

const modules: Record<string, unknown> = {
  vue: Vue,
  "~/composables/auth/useAuth": {
    useAuth: () => ({
      cardLogin,
      cardSignup: vi.fn(),
      getCardAuthMethods: async () => [
        { id: "library-card", label: "Bibliotheksausweis" },
      ],
    }),
  },
  "~/composables/auth/useRateLimitNotice": { useRateLimitNotice },
  "~/composables/auth/useReturnTarget": {
    useReturnTarget: () => ({ follow: vi.fn() }),
  },
  "~/composables/useLegalAcceptance.js": {
    useLegalAcceptance: () => ({
      documents: Vue.ref([]),
      accepted: Vue.ref({}),
      allAccepted: Vue.ref(true),
      buildPayload: () => null,
    }),
  },
  "~~/stores/auth.js": { useAuthStore: () => ({ getUser: null }) },
  "~/utils/checkoutErrors.js": { addressBlacklistedRefusalOf },
  "~/components/checkout/CheckoutAddressBlacklistedAlert.vue": {
    default: empty,
  },
};

vi.stubGlobal("definePageMeta", () => {});
vi.stubGlobal("usePageTitle", () => {});
vi.stubGlobal("navigateTo", vi.fn());
vi.stubGlobal("useI18n", useI18n);
vi.stubGlobal("useNotification", () => notification);
vi.stubGlobal("useRoute", () => ({ params: { appId: "library-card" } }));

/** The component of a file in `app/`, its imports taken from `modules`. */
function componentOf(path: string): Vue.Component {
  const file = join(import.meta.dirname, "../app", path);
  const { descriptor } = parse(readFileSync(file, "utf8"), { filename: file });
  const { content } = compileScript(descriptor, {
    id: path,
    inlineTemplate: true,
  });
  const { outputText } = ts.transpileModule(content, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ESNext,
    },
  });
  const exported: { default?: Vue.Component } = {};
  new Function("exports", "require", outputText)(exported, (from: string) => {
    if (!(from in modules)) throw new Error(`No module for ${from}`);
    return modules[from];
  });
  return exported.default!;
}

modules["~/components/auth/CardLoginCard"] = {
  __esModule: true,
  default: componentOf("components/auth/CardLoginCard.vue"),
};
const page = componentOf("pages/card-login/[appId].vue");

const slotted = (tag: string): Vue.Component => ({
  setup: (_, { slots }) => () => Vue.h(tag, slots.default?.()),
});
const stubs: Record<string, Vue.Component> = {
  PageBackground: slotted("main"),
  UCard: slotted("section"),
  UForm: slotted("form"),
  UFormField: slotted("label"),
  UButton: slotted("button"),
  UCheckbox: empty,
  UIcon: empty,
  NuxtLink: slotted("a"),
  UAlert: {
    props: ["title", "description"],
    setup: (props) => () =>
      Vue.h("div", { role: "alert" }, `${props.title}: ${props.description}`),
  },
  UInput: {
    props: ["modelValue"],
    emits: ["update:modelValue"],
    setup: (_, { emit }) => () =>
      Vue.h("input", {
        onInput: (event: Event) =>
          emit("update:modelValue", (event.target as HTMLInputElement).value),
      }),
  },
};

const settled = () => new Promise((resolve) => setTimeout(resolve));
let unmount = () => {};

/** The page after someone entered a card the route refused with `error`. */
async function refusedWith(error: unknown) {
  cardLogin.mockRejectedValueOnce(error);
  const app = Vue.createApp(page);
  app.use(createI18n({ legacy: false, locale: "de", messages: { de } }));
  for (const [name, component] of Object.entries(stubs)) {
    app.component(name, component);
  }
  const root = document.createElement("div");
  app.mount(root);
  unmount = () => app.unmount();
  await settled();

  for (const input of root.querySelectorAll("input")) {
    input.value = "4711";
    input.dispatchEvent(new Event("input"));
  }
  root.querySelector("form")!.dispatchEvent(new Event("submit"));
  await settled();
  expect(cardLogin).toHaveBeenCalledTimes(1);
  return root;
}

const alertOf = (root: HTMLElement) =>
  root.querySelector('[role="alert"]')?.textContent;

afterEach(() => {
  unmount();
  vi.clearAllMocks();
});

describe("a refused sign-in by card", () => {
  it("names the wait of a rate limit", async () => {
    const root = await refusedWith({
      statusCode: 429,
      statusMessage: "Too Many Requests",
      response: { status: 429, headers: new Headers({ "Retry-After": "120" }) },
      data: { statusCode: 429, data: { retryAfterSeconds: 120 } },
    });

    expect(notification.error).toHaveBeenCalledExactlyOnceWith(
      "Bitte versuchen Sie es in 2 Minuten erneut.",
      "Zu viele Versuche",
    );
    expect(alertOf(root)).toBeUndefined();
  });

  it("shows the error of a wrong card in the form as before", async () => {
    const root = await refusedWith({
      statusCode: 401,
      statusMessage: "Card authentication failed",
      response: { status: 401, headers: new Headers() },
      data: { statusCode: 401, data: {} },
    });

    expect(alertOf(root)).toBe(
      "Anmeldung fehlgeschlagen: Card authentication failed",
    );
    expect(notification.error).not.toHaveBeenCalled();
  });
});
