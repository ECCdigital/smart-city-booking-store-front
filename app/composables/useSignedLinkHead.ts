/**
 * For a page whose address carries the key to a booking (a token, an id from
 * a mail): no referrer carries the key on, and search engines leave the page
 * out. Links on the page are the matter of `utils/addressKey.js`.
 */
export function useSignedLinkHead() {
  useHead({
    meta: [
      { name: "referrer", content: "no-referrer" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  });
}
