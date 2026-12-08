import { createBrowserErrorsHandler } from "~~/server/utils/browserErrors.js";

/**
 * Errors from the storefront's browser, as `browser.error` lines
 * (ECCdigital/tickets#1457). Always answers 204, see
 * `server/utils/browserErrors.js`.
 */
export default defineEventHandler(createBrowserErrorsHandler());
