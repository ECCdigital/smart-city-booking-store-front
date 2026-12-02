import { version } from "~~/package.json";
import { reportBrowserErrors } from "~/utils/browserErrorReporter";

/**
 * Reports errors in the browser to the BFF, which writes them as
 * `browser.error` (ECCdigital/tickets#1457). See
 * `app/utils/browserErrorReporter.ts` for what is reported.
 */
export default defineNuxtPlugin({
  name: "browser-errors",
  setup(nuxtApp) {
    const { app } = useRuntimeConfig();
    reportBrowserErrors({
      nuxtApp,
      router: useRouter(),
      target: window,
      origin: window.location.origin,
      endpoint: `${app.baseURL.replace(/\/$/, "")}/api/browser-errors`,
      version,
    });
  },
});
