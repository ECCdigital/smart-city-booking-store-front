import { beforeEach, describe, expect, it, vi } from "vitest";

import { parseReturnTarget } from "~~/shared/utils/returnTarget";

// The middleware relies on Nuxt's auto-imported helpers.
vi.stubGlobal("defineNuxtRouteMiddleware", (middleware) => middleware);
const navigateTo = vi.fn((target) => target);
vi.stubGlobal("navigateTo", navigateTo);

let catalog = null;
let instanceCatalog = null;
let fetchError = null;
let authValid = false;
vi.mock("~/composables/api/useCatalog.js", () => ({
  useCatalog: () => ({
    // Without a slug the BFF answers with the instance catalog: the portal.
    fetchCatalog: async (slug = null) => {
      if (fetchError) throw fetchError;
      return slug ? catalog : instanceCatalog;
    },
  }),
}));
vi.mock("~/composables/auth/useAuth.js", () => ({
  useAuth: () => ({ validateAuth: async () => authValid }),
}));

const { default: catalogAuth } = await import("~/middleware/catalog-auth.js");

/** The return target the login page reads from the middleware's answer. */
function returnTargetOf(loginPath) {
  const url = new URL(loginPath, "http://storefront.invalid");
  expect(url.pathname).toBe("/login");
  return parseReturnTarget(url.searchParams.get("redirect"));
}

const route = (fullPath) => ({
  params: { catalogSlug: "sport" },
  fullPath,
});

describe("catalog-auth", () => {
  beforeEach(() => {
    navigateTo.mockClear();
    catalog = { visibility: "private" };
    instanceCatalog = { type: "instance", visibility: "public" };
    fetchError = null;
    authValid = false;
  });

  it("sends a guest of a private catalog to the login and back to the page, query included", async () => {
    const fullPath = "/catalog/sport?category=room&page=2#results";

    const loginPath = await catalogAuth(route(fullPath));

    expect(returnTargetOf(loginPath)).toBe(fullPath);
  });

  it("keeps the query when the catalog answers 401", async () => {
    fetchError = { statusCode: 401 };
    const fullPath = "/catalog/sport/search?q=a%26b&tags=x&tags=y";

    const loginPath = await catalogAuth(route(fullPath));

    expect(returnTargetOf(loginPath)).toBe(fullPath);
  });

  it("carries no target that leaves the storefront", async () => {
    const loginPath = await catalogAuth(route("//evil.example/catalog/sport"));

    expect(loginPath).toBe("/login");
  });

  it("lets a signed-in user through", async () => {
    authValid = true;

    await catalogAuth(route("/catalog/sport?category=room"));

    expect(navigateTo).not.toHaveBeenCalled();
  });

  describe("on a page outside a slug catalog", () => {
    const portalRoute = (fullPath) => ({ params: {}, fullPath });

    it("sends a guest of a private portal from the start page to the login and back", async () => {
      instanceCatalog = { type: "instance", visibility: "private" };

      const loginPath = await catalogAuth(portalRoute("/"));

      expect(returnTargetOf(loginPath)).toBe("/");
    });

    it("sends a guest of a private portal from the search to the login and back, query included", async () => {
      instanceCatalog = { type: "instance", visibility: "private" };
      const fullPath = "/search?q=halle&start=2026-12-10";

      const loginPath = await catalogAuth(portalRoute(fullPath));

      expect(returnTargetOf(loginPath)).toBe(fullPath);
    });

    it("lets a signed-in user of a private portal through", async () => {
      instanceCatalog = { type: "instance", visibility: "private" };
      authValid = true;

      await catalogAuth(portalRoute("/search?q=halle"));

      expect(navigateTo).not.toHaveBeenCalled();
    });

    it("lets a guest of a public portal through", async () => {
      await catalogAuth(portalRoute("/search?q=halle"));

      expect(navigateTo).not.toHaveBeenCalled();
    });
  });
});
