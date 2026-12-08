// A document URL is configuration rather than visitor input, but it still ends
// up in an href -- a javascript: or data: value would run in the storefront's
// origin.
const SAFE_PROTOCOLS = ["http:", "https:"];

/**
 * The URL of a legal document, fit for an href: http or https only.
 *
 * Parsing instead of matching on the string also covers the control
 * characters that browsers strip out of an href before following it. The base
 * is only there so that a relative path stays valid; it resolves against the
 * storefront either way, so the origin it names is never used.
 *
 * @param {unknown} value
 * @returns {string | null} The trimmed URL, or `null` when it is unsafe or empty.
 */
export function safeDocumentUrlOf(value) {
  if (typeof value !== "string") return null;

  const url = value.trim();
  if (url === "") return null;

  try {
    const { protocol } = new URL(url, "https://storefront.invalid");
    return SAFE_PROTOCOLS.includes(protocol) ? url : null;
  } catch {
    return null;
  }
}
