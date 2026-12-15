/**
 * The add-ons a checkout offers next to its lead bookable, loaded from the
 * lead's `checkoutBookableIds`.
 */

import { isNotAvailableError } from "./catalogDetail.js";
import { mandatoryAddonsOf } from "./checkoutCart";

const MISSING = Symbol("missing");

/**
 * Loads every add-on of `lead` with `fetchAddon(bookableId)`, each with the
 * mandatory add-ons it brings into the cart itself. Returns `offered`,
 * `[{ item, mandatory }]` in the order of the lead's entries, and `required`,
 * the items the lead does not offer but an offered one requires.
 *
 * An optional add-on the backend no longer has (404), or whose mandatory
 * add-on it no longer has, is left out, so a deleted add-on does not block
 * the lead. A missing mandatory add-on of the lead and every other failure
 * is thrown on.
 */
export async function loadCheckoutAddons(lead, fetchAddon) {
  const requests = new Map();
  const fetchOnce = (id) => {
    if (!requests.has(id)) requests.set(id, fetchAddon(id));
    return requests.get(id);
  };

  /** The add-on and everything it requires, itself first. */
  async function loadWithRequired(addonId) {
    const seen = new Set([lead.id, addonId]);
    const items = [];
    let pending = [addonId];
    while (pending.length > 0) {
      const loaded = await Promise.all(pending.map(fetchOnce));
      items.push(...loaded);
      pending = loaded
        .flatMap(mandatoryAddonsOf)
        .map((entry) => entry.bookableId)
        .filter((id) => !seen.has(id) && seen.add(id));
    }
    return items;
  }

  const loaded = await Promise.all(
    (lead?.checkoutBookableIds ?? []).map(async ({ bookableId, mandatory }) => {
      try {
        const [item, ...required] = await loadWithRequired(bookableId);
        return { item, mandatory, required };
      } catch (error) {
        if (!mandatory && isNotAvailableError(error)) return MISSING;
        throw error;
      }
    }),
  );

  const addons = loaded.filter((addon) => addon !== MISSING);
  const offeredIds = new Set(addons.map(({ item }) => item.id));
  const required = new Map(
    addons
      .flatMap((addon) => addon.required)
      .filter((item) => !offeredIds.has(item.id))
      .map((item) => [item.id, item]),
  );
  return {
    offered: addons.map(({ item, mandatory }) => ({ item, mandatory })),
    required: [...required.values()],
  };
}
