import "dotenv/config";
import { HERO_PREVIEW_ROUTES } from "./shared/utils/heroPreviewRoutes";
import { CUSTOMER_UPLOAD_ROUTES } from "./shared/utils/customerUploadRoutes";
import { RETIRED_PAGE_ROUTE_RULES } from "./shared/utils/retiredPages";

// The Hero's Live Preview is framed by the admin UI, so it alone drops
// `X-Frame-Options` and is kept out of search indexes. Which origin may frame
// it is only known at start-up and is added in
// `server/plugins/hero-preview-headers.ts`; every other route keeps `'self'`.
const heroPreviewRouteRule = {
  headers: { "X-Robots-Tag": "noindex" },
  security: { headers: { xFrameOptions: false } },
};

// What a page loads besides itself and the API does not count against the
// rate limit (ECCdigital/tickets#555). The build's own files and `public/`
// never reach the limiter, Nitro serves them before it. The messages, the
// instance's stylesheet, font and favicon and each catalog's stylesheet change
// only with a deploy or a new Theme Bundle and are exempt here.
const unlimitedRouteRule = { security: { rateLimiter: false } };
const UNLIMITED_ROUTES = [
  // Nuxt renders an error page through this route, with the headers of the
  // request that failed. Limited, a 429 would end in Nuxt's bare fallback
  // page instead of `app/error.vue`.
  "/__nuxt_error",
  "/_i18n/**",
  "/api/theme/css",
  "/api/theme/font",
  "/api/theme/favicon",
  // A route rule cannot match `<slug>.css` inside a segment, so the catalog
  // stylesheets have a segment of their own.
  "/api/theme/catalog/**",
];

// Images and icons do not count against it either. Both routes also fetch
// from foreign hosts, so each keeps a budget of its own, four times as large.
const proxyRouteRule = {
  security: { rateLimiter: { tokensPerInterval: 2000 } },
};
const PROXY_ROUTES = ["/api/img", "/api/_nuxt_icon/**"];

// The routes of customer uploads stream their files to the backend and check
// the size against the instance limits themselves: nuxt-security's limiter
// (8 MB for multipart) and XSS validator (reads the whole body) stay out of
// the way. See `shared/utils/customerUploadRoutes.ts`.
const customerUploadRouteRule = {
  security: { requestSizeLimiter: false, xssValidator: false },
};

// Errors from the browser (ECCdigital/tickets#1457) keep a budget of their
// own, 10 per address and minute, and always answer 204: nuxt-security's
// limiter, size limiter and XSS validator would answer 429, 413 or 400
// instead. The route reads at most 8 KB itself and checks its schema.
const browserErrorsRouteRule = {
  security: { rateLimiter: false, requestSizeLimiter: false, xssValidator: false },
};

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: "2025-07-15",
  devtools: { enabled: true },
  ssr: true,
  nitro: {
    preset: "node-server",
  },

  pages: true,

  // The client build gets `hidden` source maps: the bundle does not point at
  // them, and `modules/hidden-source-maps.ts` moves them out of the public
  // files to `.output/sourcemaps`, where the BFF translates the stacks of
  // browser errors with them (ECCdigital/tickets#1457).
  sourcemap: { client: "hidden" },

  // Agent worktrees (Claude Code, Cursor) live under .claude/ inside the
  // project and bring their own node_modules; the dev watcher would otherwise
  // pick them up and run out of file descriptors (EMFILE on macOS).
  ignore: [".claude/**"],

  vite: {
    server: {
      // Dev-Tunnel (cloudflared/trycloudflare) fuer HTTPS-Tests am Handy:
      // Vite blockt sonst fremde Host-Header mit "Blocked request".
      allowedHosts: [".trycloudflare.com"],
    },
    // nuxt-security's `removeLoggers` drops `console` and `debugger` through
    // esbuild, which Vite 8 (Nuxt 4.5) no longer uses. The Oxc minifier does
    // it for the client bundle instead.
    $client: {
      build: {
        rolldownOptions: {
          output: {
            minify: { compress: { dropConsole: true, dropDebugger: true } },
          },
        },
      },
    },
  },

  runtimeConfig: {
    adminBaseUrl: "",
    apiBaseUrl: "",
    userBaseUrl: "",
    cacheEnabled: false,
    // The client's `hidden` source maps, which translate browser errors
    // (ECCdigital/tickets#1457). Empty: `.output/sourcemaps` below the
    // working directory, where the build leaves them.
    sourceMapDir: "",
    // make values available on the client via `useRuntimeConfig().public`
    public: {
      adminBaseUrl: "",
      apiBaseUrl: "",
      userBaseUrl: "",
      silentSsoEnabled: false,
    },
  },
  routeRules: {
    // The fonts of the curated list (ECCdigital/tickets#531) carry their
    // version in the file name, so they are cached for good. Nitro serves the
    // rest of `public/` without a Cache-Control of its own.
    "/fonts/**": {
      headers: { "cache-control": "public, max-age=31536000, immutable" },
    },
    // Colour mode is now in the SSR HTML (cookie + html class). A shared ISR
    // cache would serve one visitor's mode to the next for 300s.
    "/catalog/**": { ssr: true },
    ...Object.fromEntries(
      HERO_PREVIEW_ROUTES.map((route) => [route, heroPreviewRouteRule]),
    ),
    ...Object.fromEntries(
      UNLIMITED_ROUTES.map((route) => [route, unlimitedRouteRule]),
    ),
    ...Object.fromEntries(
      PROXY_ROUTES.map((route) => [route, proxyRouteRule]),
    ),
    ...Object.fromEntries(
      CUSTOMER_UPLOAD_ROUTES.map((route) => [route, customerUploadRouteRule]),
    ),
    "/api/browser-errors": browserErrorsRouteRule,
    ...RETIRED_PAGE_ROUTE_RULES,
  },

  modules: [
    "~~/modules/tenant-routes",
    "~~/modules/hidden-source-maps",
    "@nuxt/eslint",
    "@nuxt/fonts",
    "@nuxt/icon",
    "@nuxt/ui",
    "@nuxtjs/i18n",
    "@pinia/nuxt",
    "nuxt-security",
    "@vueuse/nuxt",
    "@nuxtjs/color-mode",
    "@nuxtjs/leaflet",
  ],
  css: ["~/assets/css/main.css"],
  colorMode: {
    classSuffix: "",
    preference: "system",
    fallback: "light",
    storage: "cookie",
  },
  i18n: {
    locales: [
      {
        code: "de",
        name: "Deutsch",
        file: "de.json",
      },
      {
        code: "en",
        name: "English",
        file: "en.json",
      },
    ],
    defaultLocale: "de",
    // The vue-i18n fallback lives in i18n/i18n.config.ts - see the comment there.
    //
    // One path per page, whatever the language: the locale is carried by the
    // `i18n_redirected` cookie alone. `prefix_except_default` would put English
    // under `/en`, and the app is not built for that -- roughly sixty links,
    // redirects and middleware guards assemble raw paths ("/account",
    // "/login?redirect=...") and `useTenantRoute` compares `route.path` against
    // one to mark the active tab. Every one of them would have to learn the
    // prefix, and each new link would be another chance to forget it. The cost
    // is that a language cannot be linked to or indexed separately; bring the
    // prefix back only together with a routing helper every link goes through.
    strategy: "no_prefix",
    lazy: true,
    langDir: "locales/",
    detectBrowserLanguage: {
      useCookie: true,
      cookieKey: "i18n_redirected",
    },
  },
  security: {
    rateLimiter: {
      tokensPerInterval: 500,
      interval: 300000,
      // The server's own requests without `X-Forwarded-For`, such as the
      // session check while it renders a page, carry no address, and every
      // visitor's would share one budget. They go free; the page they render
      // has counted already. Its requests that forward the visitor's
      // `X-Forwarded-For` still count against the visitor
      // (ECCdigital/tickets#555).
      whiteList: [""],
      headers: false,
      driver: {
        name: "lruCache",
      },
    },
    headers: {
      // HSTS + upgrade-insecure-requests break local HTTP dev in Safari (forces https://localhost).
      strictTransportSecurity:
        process.env.NODE_ENV === "development" ? false : undefined,
      // OpenStreetMap's tile servers reject requests that carry no Referer and
      // answer with a 403 "Access blocked" placeholder tile, so every map goes
      // grey. nuxt-security defaults to `no-referrer`; the browser default only
      // ever leaks the bare origin cross-origin, which is what OSM's tile usage
      // policy asks an app to identify itself with.
      referrerPolicy: "strict-origin-when-cross-origin",
      contentSecurityPolicy: {
        "img-src": ["'self'", "data:", "https://*.tile.openstreetmap.org", "https://www.orka-mv.de"],
        // Mobile Key / QR-Scan: ohne 'wasm-unsafe-eval' verweigert der Browser die
        // WebAssembly-Kompilierung des zxing-Decoders. Der Scanner startet dann stumm
        // nicht — es gibt keine Fehlermeldung, nur ein leeres Bild. Die Decoder-Datei
        // selbst liegt unter public/wasm/ und ist versionsgekoppelt (siehe README.md).
        "script-src": ["'self'", "https:", "'unsafe-inline'", "'wasm-unsafe-eval'"],
        "upgrade-insecure-requests":
          process.env.NODE_ENV === "development" ? false : true,
      },
      // Mobile Key / QR-Scan: nuxt-security setzt per Default `camera=()` und sperrt
      // getUserMedia damit auch für die eigene Herkunft. Der Scanner braucht
      // ausdrücklich `camera=(self)`.
      // „Mein Standort“ on the start page: the default `geolocation=()` blocks
      // getCurrentPosition the same way, and the browser never asks for the
      // position. The map needs `geolocation=(self)`.
      permissionsPolicy: {
        camera: ["self"],
        geolocation: ["self"],
      },
    },
    nonce: true,
  },
});
