import { readFileSync } from "node:fs";
import * as h3 from "h3";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { runInRequest } from "~~/server/api/utils/logger.js";
import { createBackend, createBrowser, createStorefront } from "./fixtures/tokenWorld";

/**
 * ECCdigital/tickets#1455: the theme's files and the image proxy fetch from
 * the API through the wrapper too. They carry the request's id, a dead API
 * writes the wrapper's one line `api.call`, and the fallback for a failed
 * call writes none of its own.
 */

const g = globalThis as Record<string, unknown>;
for (const name of ["setHeader", "getHeader", "setHeaders"] as const) g[name] = h3[name];
// Every read asks the API again, so each test sets its own bundle.
process.env.NUXT_THEME_REVALIDATE_SECONDS = "0";

const FONT = readFileSync(new URL("./fixtures/fonts/figtree-5.3.0-latin-400-normal.woff2", import.meta.url));
const MEDIA = "/api/v2/instance/media/66f1c2000000000000000009/file";
const IMAGE = Buffer.from("89504e470d0a1a0a", "hex");

let loadThemeFont: typeof import("~~/server/utils/themeFontFile").loadThemeFont;
let faviconRoute: h3.EventHandler;
let imageRoute: h3.EventHandler;

beforeAll(async () => {
  ({ loadThemeFont } = await import("~~/server/utils/themeFontFile"));
  ({ default: faviconRoute } = await import("~~/server/api/theme/favicon.get"));
  ({ default: imageRoute } = await import("~~/server/api/img.get"));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

type Call = { url: string; requestId: string | null };

/** The native `fetch` of the server: answers by `answer`, records each call. */
function stubFetch(answer: (url: string) => Promise<Response>) {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", (input: string | URL | Request, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    calls.push({ url, requestId: new Headers(init?.headers).get("x-request-id") });
    return answer(url);
  });
  return calls;
}

const unreachable = () =>
  Promise.reject(new TypeError("fetch failed", { cause: Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" }) }));

const fontEntry = (etag: string) =>
  ({ etag, bundle: { font: { source: "media", reference: { url: MEDIA } } } }) as never;

describe("an uploaded instance font", () => {
  it("is asked from the API with the request's id", async () => {
    const calls = stubFetch(async () => new Response(FONT, { headers: { "content-type": "font/woff2" } }));
    const storefront = createStorefront(createBackend(), {});

    const loaded = await runInRequest({ requestId: "id-of-the-page", errCode: null }, () => loadThemeFont(fontEntry("font-ok")));

    expect(loaded?.bytes?.length).toBe(FONT.length);
    expect(calls).toEqual([{ url: `http://backend${MEDIA}`, requestId: "id-of-the-page" }]);
    expect(storefront.lines()).toEqual([]);
  });

  it("writes only the wrapper's line api.call when the API is down", async () => {
    stubFetch(unreachable);
    const storefront = createStorefront(createBackend(), {});

    const loaded = await loadThemeFont(fontEntry("font-down"));

    expect(loaded).toBeNull();
    expect(storefront.lines()).toEqual([
      expect.objectContaining({ level: 50, log_event: "api.call", err_code: "backend_unreachable" }),
    ]);
  });

  it("writes no line when the API answers an error: the system font stands in", async () => {
    stubFetch(async () => Response.json({ code: "media_not_found" }, { status: 404 }));
    const storefront = createStorefront(createBackend(), {});

    const loaded = await loadThemeFont(fontEntry("font-missing"));

    expect(loaded).toBeNull();
    expect(storefront.lines()).toEqual([]);
  });
});

describe("the instance favicon on the API", () => {
  function world(faviconUrl: string) {
    const backend = createBackend();
    backend.answerWith("/api/catalog/themes", 200, { faviconUrl });
    const storefront = createStorefront(backend, { "/api/theme/favicon": faviconRoute });
    // The test's bundle has neither Hero nor background, which theme.bundle tells.
    return { ...storefront, lines: () => storefront.lines().filter((line) => line.log_event !== "theme.bundle") };
  }

  it("is asked from the API with the request's id", async () => {
    const calls = stubFetch(async () => new Response(IMAGE, { headers: { "content-type": "image/png" } }));
    const storefront = world(`http://backend${MEDIA}?favicon=ok`);

    const answer = await createBrowser({}).call(storefront, "/api/theme/favicon");

    expect(answer.status).toBe(200);
    expect(calls).toEqual([
      { url: `http://backend${MEDIA}?favicon=ok`, requestId: answer.headers.get("x-request-id") },
    ]);
  });

  it("writes only the wrapper's line api.call when the API is down: the bundled favicon stands in", async () => {
    stubFetch(unreachable);
    const storefront = world(`http://backend${MEDIA}?favicon=down`);

    const answer = await createBrowser({}).call(storefront, "/api/theme/favicon");

    expect(answer.status).toBe(200);
    expect(answer.headers.get("content-type")).toBe("image/x-icon");
    expect(storefront.lines()).toEqual([
      expect.objectContaining({ level: 50, log_event: "api.call", err_code: "backend_unreachable" }),
    ]);
  });

  it("writes no line when the API answers an error: the bundled favicon stands in", async () => {
    stubFetch(async () => Response.json({ code: "media_not_found" }, { status: 404 }));
    const storefront = world(`http://backend${MEDIA}?favicon=missing`);

    const answer = await createBrowser({}).call(storefront, "/api/theme/favicon");

    expect(answer.status).toBe(200);
    expect(answer.headers.get("content-type")).toBe("image/x-icon");
    expect(storefront.lines()).toEqual([]);
  });
});

describe("the Theme Bundle", () => {
  it("writes no line when the API answers an error: the stored copy or the default theme stands in", async () => {
    stubFetch(async () => new Response(IMAGE, { headers: { "content-type": "image/png" } }));
    const backend = createBackend();
    backend.answerWith("/api/catalog/themes", 503, { code: "service_unavailable" });
    const storefront = createStorefront(backend, { "/api/theme/favicon": faviconRoute });

    const answer = await createBrowser({}).call(storefront, "/api/theme/favicon");

    expect(answer.status).toBe(200);
    expect(storefront.lines()).toEqual([]);
  });
});

describe("an image of the API through the image proxy", () => {
  const world = () => createStorefront(createBackend(), { "/api/img": imageRoute });

  it("is asked from the API with the request's id", async () => {
    const calls = stubFetch(async () => new Response(IMAGE, { headers: { "content-type": "image/png" } }));

    const answer = await createBrowser({}).call(world(), `/api/img?url=${encodeURIComponent(MEDIA)}`);

    expect(answer.status).toBe(200);
    expect(calls).toEqual([{ url: `http://backend${MEDIA}`, requestId: answer.headers.get("x-request-id") }]);
  });

  it("answers 502 with the wrapper's line api.call when the API is down", async () => {
    stubFetch(unreachable);
    const storefront = world();

    const answer = await createBrowser({}).call(storefront, `/api/img?url=${encodeURIComponent(MEDIA)}`);

    expect(answer.status).toBe(502);
    expect(storefront.lines()).toEqual([
      expect.objectContaining({ level: 50, log_event: "api.call", err_code: "backend_unreachable" }),
    ]);
  });
});
