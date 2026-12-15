/**
 * Pages a guest opens with the link of a mail. Their address carries the
 * guest's key to one booking, and the key must not travel to other pages'
 * addresses: not into the navigation, not into a tenant chosen on the page.
 *
 * By the first segment of their path:
 * - `keys`: the query parameters that are such a key.
 * - `afterSignIn`: where the sign-in leads from a page that needs none, so
 *   the key stays out of it. The withdrawal form has none: its owner signs in
 *   to it, and anybody else needs the key on the way back.
 */
const KEY_PAGES = Object.freeze({
  withdrawal: { keys: ["token"] },
  cancellation: { keys: ["token", "hookId"], afterSignIn: "/account/bookings" },
});

/** The entry of `KEY_PAGES` for a path, also under a tenant's `/t/:tenantID`. */
function keyPageOf(path) {
  const [, page] =
    /^(?:\/t\/[^/]+)?\/([^/]+)\//.exec(String(path ?? "")) ?? [];
  return Object.hasOwn(KEY_PAGES, page ?? "") ? KEY_PAGES[page] : null;
}

/**
 * Whether the address is such a page opened with its key.
 *
 * @param {string} path
 * @param {Record<string, unknown>} query
 * @returns {boolean}
 */
export function carriesAddressKey(path, query) {
  return keyPageOf(path)?.keys.some((key) => key in (query ?? {})) ?? false;
}

/**
 * The query a page hands on to its links, without its key. Every other
 * page's query stays as it is, a `token` of its own included.
 *
 * @param {string} path The page the links stand on
 * @param {Record<string, unknown>} query
 */
export function withoutAddressKey(path, query) {
  if (!carriesAddressKey(path, query)) {
    return query;
  }
  const { keys } = keyPageOf(path);
  return Object.fromEntries(
    Object.entries(query).filter(([key]) => !keys.includes(key)),
  );
}

/**
 * Whether the page opens with its key alone and needs no sign-in: its address
 * never goes into one, not even a silent one.
 *
 * @param {string} path
 * @returns {boolean}
 */
export function needsNoSignIn(path) {
  return Boolean(keyPageOf(path)?.afterSignIn);
}

/**
 * Where the sign-in and the registration return to from a page.
 *
 * @param {{ path: string, fullPath: string }} route
 * @returns {string}
 */
export function signInTargetOf({ path, fullPath }) {
  return keyPageOf(path)?.afterSignIn ?? fullPath;
}
