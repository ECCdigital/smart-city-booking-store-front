/**
 * The Nitro routes that take a customer upload (glossary "Kunden-Upload", in
 * the UI "Nachweis") as a multipart body: the checkout with the files of its
 * upload fields, the account's routes of a booking and the guest's routes
 * by signed link.
 *
 * `nuxt.config.js` exempts them from nuxt-security's `requestSizeLimiter`
 * and `xssValidator`. The limiter refuses multipart above 8 MB with a bare
 * 413, below the instance limit of a file (10 MB by default) and of a
 * booking. The validator reads the whole multipart body into memory and runs
 * its filter over the file bytes, so the body is no longer streamed, and a
 * file name with `<` or `>` turns the upload away. `customerUploadProxy`
 * checks the size itself, against the instance limits, with the backend's
 * codes; file names and texts are never rendered as HTML.
 *
 * Patterns as Nitro's route rules match them: `/**` also matches the path
 * itself.
 */
export const CUSTOMER_UPLOAD_ROUTES = [
  "/api/checkout/complete-with-uploads",
  "/api/checkout/group-complete-with-uploads",
  "/api/bookings/*/*/customer-uploads/**",
  "/api/proof-link/**",
] as const;
