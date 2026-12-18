import * as h3 from "h3";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { themeAssetVersion } from "~~/shared/utils/themeAssetVersion";

/**
 * ECCdigital/tickets#1774: a theme asset is cached as immutable only when the
 * version its URL asks for is the one this server renders. During a mixed
 * rollout, or on the way back, a replica of another render revision — or one
 * that holds another Theme Bundle — answers such a URL with its own output,
 * which must not stay in a browser for a year.
 */

const g = globalThis as Record<string, unknown>;
for (const name of [
  "defineEventHandler",
  "createError",
  "getQuery",
  "getHeader",
  "setHeader",
  "setResponseStatus",
  "removeResponseHeader",
] as const) {
  g[name] = h3[name];
}

const ETAG = "bundle-etag";
const MEDIA = "/api/v2/instance/media/66f1c2000000000000000009/file";

vi.mock("~~/server/api/utils/themeBundle.ts", () => ({
  getThemeEntry: async () => ({
    etag: ETAG,
    bundle: { theme: { colors: { primary: "#123456" } }, font: { source: "media", reference: { url: MEDIA } } },
  }),
}));
vi.mock("~~/server/utils/themeFontFile", () => ({
  loadThemeFont: async () => ({ bytes: Buffer.from("wOF2"), font: undefined }),
}));

let request: (path: string, headers?: Record<string, string>) => Promise<Response>;

beforeAll(async () => {
  const router = h3.createRouter();
  router.get("/api/theme/css", (await import("~~/server/api/theme/css.get.js")).default);
  router.get("/api/theme/catalog/**", (await import("~~/server/api/theme/catalog/[slug].css.get.js")).default);
  router.get("/api/theme/font", (await import("~~/server/api/theme/font.get")).default);
  const app = h3.createApp();
  app.use(router);
  const handler = h3.toWebHandler(app);
  request = (path, headers = {}) => handler(new Request(new URL(path, "http://storefront"), { headers }));
});

const IMMUTABLE = "public, max-age=31536000, immutable";
const v = (version: string) => `?v=${encodeURIComponent(version)}`;

describe.each([
  ["the instance stylesheet", "/api/theme/css"],
  ["a catalog stylesheet", "/api/theme/catalog/sport.css"],
])("%s", (_name, path) => {
  it("is immutable under the version this server renders", async () => {
    const response = await request(path + v(themeAssetVersion(ETAG)));

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe(IMMUTABLE);
  });

  it("is not cached for long under the version of another render revision", async () => {
    const response = await request(path + v(`${ETAG}.r3`));

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).not.toContain("immutable");
    expect(response.headers.get("cache-control")).not.toContain("31536000");
  });

  it("is not cached for long under the version of another Theme Bundle", async () => {
    const response = await request(path + v(themeAssetVersion("another-etag")));

    expect(response.headers.get("cache-control")).not.toContain("immutable");
  });

  it("names its own version in the ETag, whatever the URL asks for", async () => {
    const response = await request(path + v(`${ETAG}.r3`));

    expect(response.headers.get("etag")).toBe(`"${themeAssetVersion(ETAG)}"`);
  });
});

describe("the uploaded font", () => {
  it("stays immutable under the bare etag its URL carries", async () => {
    const response = await request(`/api/theme/font${v(ETAG)}`);

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe(IMMUTABLE);
  });

  it("is not cached for long under the etag of another Theme Bundle", async () => {
    const response = await request(`/api/theme/font${v("another-etag")}`);

    expect(response.headers.get("cache-control")).not.toContain("immutable");
  });
});
