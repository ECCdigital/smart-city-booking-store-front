import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { createRouter, toRouteMatcher } from "radix3";
import { describe, expect, it } from "vitest";

import { CUSTOMER_UPLOAD_ROUTES } from "../shared/utils/customerUploadRoutes";

// The routes of customer uploads are exempt from nuxt-security's request size
// limiter (8 MB for multipart, below the instance limits) and its XSS
// validator (reads the whole body). A new upload route outside the list would
// bring both back: its files would end in a bare 413 from 8 MB on.

const root = fileURLToPath(new URL("..", import.meta.url));
const apiDir = join(root, "server/api");

/** Every file below `dir`, recursively. */
function filesIn(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? filesIn(join(dir, entry.name))
      : [join(dir, entry.name)],
  );
}

/** The path a Nitro route file answers, with a value for each parameter. */
function pathOf(file: string): string {
  const route = relative(apiDir, file)
    .replace(/\.(post|put|get|delete|patch)\.ts$/, "")
    .replace(/\.ts$/, "")
    .replace(/(^|\/)index$/, "")
    .replace(/\[[^\]]+\]/g, "x");
  return `/api/${route}`.replace(/\/$/, "");
}

/** The Nitro routes that take a body with files: POST and PUT that proxy one. */
const uploadRouteFiles = filesIn(apiDir).filter(
  (file) =>
    /\.(post|put)\.ts$/.test(file) &&
    /customerUploadProxy|proxyCustomerUpload|streamCustomerUpload/.test(
      readFileSync(file, "utf8"),
    ),
);

const matcher = toRouteMatcher(
  createRouter({
    routes: Object.fromEntries(
      CUSTOMER_UPLOAD_ROUTES.map((route) => [route, { route }]),
    ),
  }),
);
const exempt = (path: string) => matcher.matchAll(path).length > 0;

describe("routes of customer uploads skip the size limiter and the XSS validator", () => {
  it("finds the upload routes", () => {
    expect(uploadRouteFiles.length).toBeGreaterThanOrEqual(8);
  });

  it.each(uploadRouteFiles.map((file) => [relative(root, file), pathOf(file)]))(
    "%s is exempt",
    (_file, path) => {
      expect(exempt(path), path).toBe(true);
    },
  );

  it("leaves the other routes to the limiter", () => {
    expect(exempt("/api/checkout/complete")).toBe(false);
    expect(exempt("/api/checkout/group-complete")).toBe(false);
    expect(exempt("/api/bookings/x/x")).toBe(false);
    expect(exempt("/api/auth/login")).toBe(false);
  });

  it("gives them a rule without limiter and validator in nuxt.config.js", () => {
    const config = readFileSync(join(root, "nuxt.config.js"), "utf8");

    expect(config).toMatch(
      /customerUploadRouteRule = \{\s*security: \{ requestSizeLimiter: false, xssValidator: false \},?\s*\}/,
    );
    expect(config).toMatch(
      /CUSTOMER_UPLOAD_ROUTES\.map\(\(route\) => \[route, customerUploadRouteRule\]\)/,
    );
  });
});
