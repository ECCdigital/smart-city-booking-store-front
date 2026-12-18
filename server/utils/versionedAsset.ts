import type { H3Event } from "h3";
import { themeAssetVersion } from "~~/shared/utils/themeAssetVersion";

/** A year, the longest `max-age` HTTP asks caches to honour. */
const IMMUTABLE = "public, max-age=31536000, immutable";

/** What the theme assets answered before they were versioned. */
const REVALIDATING = "public, max-age=300, s-maxage=300";

/**
 * Answers the caching half of a theme asset request.
 *
 * The document head links these assets with `?v=<version>` (storefront ADR
 * 0001), which makes the URL change whenever the Theme Bundle or the render
 * revision changes. A request whose version is the one this server produces
 * can therefore be cached for as long as a cache likes. Any other request
 * keeps the short lifetime and the conditional revalidation the routes had
 * before they were versioned: one without a version — a bookmark, a crawler,
 * a hand-typed URL — and one whose version this server does not render. The
 * latter reaches a replica of another release during a rollout or a
 * rollback, or one that still holds the previous Theme Bundle; what it
 * answers is not what the URL names, so it must not be pinned for a year
 * (ECCdigital/tickets#1774).
 *
 * @param event - The request being answered.
 * @param etag - The current bundle etag, or `null` when none is known.
 * @param linkedVersion - The `v` this server links the asset with for `etag`.
 *   The theme asset version unless the route's URL carries another one.
 * @returns `true` when the request has been answered with a 304 and the caller
 *   should return without a body.
 */
export function serveVersionedAsset(
  event: H3Event,
  etag: string | null,
  linkedVersion: (etag: string) => string = themeAssetVersion,
): boolean {
  const requested = getQuery(event).v;
  const current = etag ? requested === linkedVersion(etag) : false;

  setHeader(event, "Cache-Control", current ? IMMUTABLE : REVALIDATING);
  if (!etag) return false;

  const quoted = `"${themeAssetVersion(etag)}"`;
  setHeader(event, "ETag", quoted);

  if (getHeader(event, "if-none-match") === quoted) {
    setResponseStatus(event, 304);
    return true;
  }
  return false;
}

/**
 * Keeps an answer out of every cache. For a theme asset that came out
 * degraded — the instance font could not be fetched — which must not be
 * pinned under its versioned URL for a year, nor revalidated into a 304.
 *
 * @param event - The request being answered.
 */
export function serveUncached(event: H3Event): void {
  setHeader(event, "Cache-Control", "no-store");
  removeResponseHeader(event, "ETag");
}
