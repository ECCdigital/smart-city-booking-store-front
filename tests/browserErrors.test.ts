import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SourceMapGenerator } from "source-map-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createBrowserErrorsHandler } from "~~/server/utils/browserErrors.js";
import { createBackend, createStorefront } from "./fixtures/tokenWorld";

/**
 * ECCdigital/tickets#1457: errors from the storefront's browser come in at
 * `POST /api/browser-errors` and go out as one line `browser.error`, with
 * the stack translated through the build's `hidden` source maps.
 */

const ORIGIN = "http://storefront";
const BUNDLE_FILE = "BhX3k9Qa.js";
const CHROME_UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.85 Safari/537.36";

let mapDir: string | null = null;

afterEach(() => {
  vi.useRealTimers();
  if (mapDir) rmSync(mapDir, { recursive: true, force: true });
  mapDir = null;
});

/**
 * The directory as the build leaves it beside the server:
 * `_nuxt/<bundle>.js.map` for one bundle file, mapping its line 1, column
 * 120 (0-based) to `app/components/BookingList.vue` line 42, column 8,
 * function `loadBookings`.
 */
function sourceMaps() {
  mapDir = mkdtempSync(join(tmpdir(), "storefront-maps-"));
  mkdirSync(join(mapDir, "_nuxt"));
  const map = new SourceMapGenerator({ file: BUNDLE_FILE });
  map.addMapping({
    generated: { line: 1, column: 120 },
    original: { line: 42, column: 8 },
    source: "../../../../app/components/BookingList.vue",
    name: "loadBookings",
  });
  writeFileSync(join(mapDir, "_nuxt", `${BUNDLE_FILE}.map`), map.toString());
  return mapDir;
}

function storefrontWith(sourceMapDir = sourceMaps()) {
  return createStorefront(createBackend(), {
    "POST /api/browser-errors": createBrowserErrorsHandler({ sourceMapDir }),
  });
}

type Storefront = ReturnType<typeof createStorefront>;

/** A report as the storefront's browser sends it from its own origin. */
function report(
  storefront: Storefront,
  body: unknown,
  { origin = ORIGIN, headers = {} }: { origin?: string | null; headers?: Record<string, string> } = {},
) {
  return storefront.bff(
    new Request(`${ORIGIN}/api/browser-errors`, {
      method: "POST",
      headers: {
        host: new URL(ORIGIN).host,
        "content-type": "application/json",
        "user-agent": CHROME_UA,
        ...(origin ? { origin } : {}),
        ...headers,
      },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

const MESSAGE = "Cannot read properties of undefined (reading 'items')";

function bundleStack() {
  return [`TypeError: ${MESSAGE}`, `    at a.loadBookings (${ORIGIN}/_nuxt/${BUNDLE_FILE}:1:121)`].join("\n");
}

function browserErrorLines(storefront: Storefront) {
  return storefront.lines().filter((line) => line.log_event === "browser.error");
}

describe("browser.error — a report from the storefront's browser", () => {
  it("writes one line on error with the stack translated through the map", async () => {
    const storefront = storefrontWith();

    const answer = await report(storefront, {
      err_name: "TypeError",
      err_message: MESSAGE,
      err_stack: bundleStack(),
      page_route: "/t/:tenantID/bookables/:id()",
      client_version: "1.5.0",
    });

    expect(answer.status).toBe(204);
    expect(browserErrorLines(storefront)).toEqual([
      expect.objectContaining({
        level: 50,
        log_event: "browser.error",
        err_code: "browser_error",
        err_message: MESSAGE,
        err_stack: `TypeError: ${MESSAGE} | at loadBookings (app/components/BookingList.vue:42:9)`,
        stack_resolved: true,
        page_route: "/t/:tenantID/bookables/:id()",
        client_version: "1.5.0",
        browser: "Chrome 131",
        request_id: answer.headers.get("x-request-id"),
      }),
    ]);
  });

  it("keeps the raw stack with stack_resolved false when no map knows the file", async () => {
    const storefront = storefrontWith("/nowhere");

    await report(storefront, { err_message: MESSAGE, err_stack: bundleStack() });

    expect(browserErrorLines(storefront)).toEqual([
      expect.objectContaining({
        level: 50,
        err_code: "browser_error",
        err_stack: `TypeError: ${MESSAGE} | at a.loadBookings (${ORIGIN}/_nuxt/${BUNDLE_FILE}:1:121)`,
        stack_resolved: false,
      }),
    ]);
  });

  it("writes a chunk that failed to load on warn as chunk_load_failed", async () => {
    const storefront = storefrontWith();

    await report(storefront, {
      err_name: "ChunkLoadError",
      err_message: "Loading chunk 731 failed.",
      err_stack: `ChunkLoadError: Loading chunk 731 failed.\n    at a.f.j (${ORIGIN}/_nuxt/${BUNDLE_FILE}:1:121)`,
      page_route: "/",
    });

    expect(browserErrorLines(storefront)).toEqual([
      expect.objectContaining({ level: 40, err_code: "chunk_load_failed", err_message: "Loading chunk 731 failed." }),
    ]);
  });

  it("writes a dynamic import Vite could not fetch on warn as chunk_load_failed", async () => {
    const storefront = storefrontWith();

    await report(storefront, {
      err_name: "TypeError",
      err_message: `Failed to fetch dynamically imported module: ${ORIGIN}/_nuxt/Cq1x2y3z.js`,
    });

    expect(browserErrorLines(storefront)).toEqual([
      expect.objectContaining({ level: 40, err_code: "chunk_load_failed" }),
    ]);
  });
});

describe("browser.error — the line carries no person", () => {
  it("carries neither IP nor user agent nor any field the schema does not know", async () => {
    const storefront = storefrontWith();

    const answer = await report(
      storefront,
      {
        err_message: "boom",
        err_stack: bundleStack(),
        page_route: "/bookings",
        client_version: "1.5.0",
        user: "kundin@example.de",
        extra: "dropped",
      },
      { headers: { "x-forwarded-for": "203.0.113.7" } },
    );

    expect(answer.status).toBe(204);
    const [line] = browserErrorLines(storefront);
    expect(Object.keys(line).sort()).toEqual(
      [
        "browser",
        "client_version",
        "err_code",
        "err_message",
        "err_stack",
        "level",
        "log_event",
        "msg",
        "page_route",
        "request_id",
        "stack_resolved",
        "time",
        "version",
      ].sort(),
    );
    expect(JSON.stringify(line)).not.toContain("203.0.113.7");
    expect(JSON.stringify(line)).not.toContain("Mozilla");
  });
});

describe("browser-errors — always 204, no line off the rules", () => {
  it("writes no line for a report from a foreign origin", async () => {
    const storefront = storefrontWith();

    const answer = await report(storefront, { err_message: "boom" }, { origin: "https://evil.example" });

    expect(answer.status).toBe(204);
    expect(browserErrorLines(storefront)).toEqual([]);
  });

  it("writes no line for a report without an origin", async () => {
    const storefront = storefrontWith();

    const answer = await report(storefront, { err_message: "boom" }, { origin: null });

    expect(answer.status).toBe(204);
    expect(browserErrorLines(storefront)).toEqual([]);
  });

  it("takes the origin of the configured user base URL as its own behind a proxy", async () => {
    const storefront = createStorefront(createBackend(), {
      "POST /api/browser-errors": createBrowserErrorsHandler({
        sourceMapDir: sourceMaps(),
        userBaseUrl: "https://buchen.example.de/",
      }),
    });

    await report(storefront, { err_message: "boom" }, { origin: "https://buchen.example.de" });
    await report(storefront, { err_message: "own host, but not the public origin" });

    expect(browserErrorLines(storefront).map((line) => line.err_message)).toEqual(["boom"]);
  });

  it("writes no line for a body of 9 KB", async () => {
    const storefront = storefrontWith();

    // Each field within its own limit, the body as a whole over 8 KB.
    const body = JSON.stringify({ err_message: "m".repeat(1300), err_stack: "x".repeat(8000) });
    expect(body.length).toBeGreaterThan(9 * 1024);

    const answer = await report(storefront, body);

    expect(answer.status).toBe(204);
    expect(browserErrorLines(storefront)).toEqual([]);
  });

  it("writes no line for a report off the schema", async () => {
    const storefront = storefrontWith();

    const answers = await Promise.all([
      report(storefront, { err_stack: bundleStack() }),
      report(storefront, { err_message: 42 }),
      report(storefront, { err_message: "   " }),
      report(storefront, { err_message: "boom", page_route: "/bookings?id=7" }),
      report(storefront, ["boom"]),
      report(storefront, "not json"),
    ]);

    expect(answers.map((answer) => answer.status)).toEqual([204, 204, 204, 204, 204, 204]);
    expect(browserErrorLines(storefront)).toEqual([]);
  });

  it("writes 10 lines for 11 reports of one address in a minute", async () => {
    const storefront = storefrontWith();

    const statuses = [];
    for (let i = 0; i < 11; i += 1) {
      const answer = await report(storefront, { err_message: `boom ${i}` });
      statuses.push(answer.status);
    }

    expect(statuses).toEqual(Array(11).fill(204));
    expect(browserErrorLines(storefront)).toHaveLength(10);
  });

  it("gives the address a new budget after a minute", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const storefront = storefrontWith();

    for (let i = 0; i < 11; i += 1) await report(storefront, { err_message: `boom ${i}` });
    vi.advanceTimersByTime(60 * 1000);
    await report(storefront, { err_message: "a minute later" });

    expect(browserErrorLines(storefront).map((line) => line.err_message).at(-1)).toBe("a minute later");
    expect(browserErrorLines(storefront)).toHaveLength(11);
  });

  it("gives every address behind the proxy a budget of its own", async () => {
    const storefront = storefrontWith();

    for (let i = 0; i < 10; i += 1) {
      await report(storefront, { err_message: `boom ${i}` }, { headers: { "x-forwarded-for": "203.0.113.7" } });
    }
    await report(storefront, { err_message: "other address" }, { headers: { "x-forwarded-for": "198.51.100.9" } });
    // A forged address left of the edge's own entry spends the same budget.
    await report(
      storefront,
      { err_message: "forged" },
      { headers: { "x-forwarded-for": "198.51.100.10, 203.0.113.7" } },
    );

    expect(browserErrorLines(storefront).map((line) => line.err_message)).toEqual([
      ...Array.from({ length: 10 }, (_, i) => `boom ${i}`),
      "other address",
    ]);
  });
});
