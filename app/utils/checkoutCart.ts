import {
  type BookableAmountLimits,
  resolveMaxAmount,
  resolvePerBookingLimit,
} from "./amountLimits";

/** An entry of a bookable's `checkoutBookableIds`. */
export interface CheckoutAddonEntry {
  bookableId: string;
  mandatory?: boolean;
  /** The amount of a mandatory add-on is chosen, not synchronous. */
  freeAmount?: boolean;
}

export interface CheckoutBookable extends BookableAmountLimits {
  id: string;
  checkoutBookableIds?: CheckoutAddonEntry[] | null;
}

export interface CheckoutPosition {
  id: string;
  /** The amount the backend books. */
  amount: number;
  /** The least it can be lowered to: another position may hold it up. */
  minAmount: number;
  /** Another chosen position requires it, so it cannot be taken out. */
  isRequired: boolean;
  /** The positions whose amount it has; empty where its amount is chosen. */
  follows: string[];
  /** The cap of a chosen amount, with those of the positions following it. */
  max: number | null;
  /** The maximum per booking among them, null where none has one. */
  maxPerBooking: number | null;
}

export function mandatoryAddonsOf(
  bookable: CheckoutBookable | null | undefined,
): CheckoutAddonEntry[] {
  return (bookable?.checkoutBookableIds ?? []).filter(
    (entry) => entry?.mandatory,
  );
}

function strictest(limits: (number | null)[]): number | null {
  const set = limits.filter((limit) => limit != null);
  return set.length > 0 ? Math.min(...set) : null;
}

/**
 * The cart of a checkout as the backend books it (its
 * `resolveCheckoutItems`): the chosen positions, the lead first, then the
 * mandatory add-ons they require, those of an add-on too.
 *
 * A synchronous add-on has the amount of the position that requires it, the
 * largest of several, also where it is the lead. One set free keeps the
 * amount chosen, 1 without a choice. Of positions that require each other the
 * first is chosen and the others follow.
 *
 * `amounts` holds the chosen amounts by id, also of an add-on that only came
 * along; `bookableOf` gives a loaded bookable, an id without one is left out.
 */
export function resolveCheckoutCart(
  chosenIds: string[],
  amounts: Record<string, number | null | undefined>,
  bookableOf: (id: string) => CheckoutBookable | null | undefined,
): CheckoutPosition[] {
  // A Set keeps the ids added while it is walked: the add-ons of add-ons.
  const ids = new Set(chosenIds.filter((id) => bookableOf(id)));
  const leaders = new Map<string, string[]>();
  for (const id of ids) {
    for (const { bookableId, freeAmount } of mandatoryAddonsOf(
      bookableOf(id),
    )) {
      if (bookableId === id || !bookableOf(bookableId)) continue;
      ids.add(bookableId);
      if (freeAmount !== true) {
        leaders.set(bookableId, [...(leaders.get(bookableId) ?? []), id]);
      }
    }
  }

  /**
   * Every position the amount of `id` follows, directly or through another;
   * `id` too where it and another require each other.
   */
  const leadersOf = (id: string, found = new Set<string>()) => {
    for (const leader of leaders.get(id) ?? []) {
      if (!found.has(leader)) {
        found.add(leader);
        leadersOf(leader, found);
      }
    }
    return found;
  };
  const order = [...ids];
  const allLeaders = new Map(order.map((id) => [id, leadersOf(id)]));
  // It follows none, or is the first of those that require each other.
  const isChoosable = (id: string) => {
    const own = allLeaders.get(id)!;
    const mutual = order.filter(
      (other) => own.has(other) && allLeaders.get(other)!.has(id),
    );
    return own.size === 0 || mutual[0] === id;
  };

  // Not where only its own add-ons do: those go with it.
  const isRequired = (id: string) => {
    const others = new Set(chosenIds.filter((other) => other !== id));
    for (const other of others) {
      for (const { bookableId } of mandatoryAddonsOf(bookableOf(other))) {
        others.add(bookableId);
      }
    }
    return others.has(id);
  };
  const chosenAmount = (id: string) => {
    const amount = Number(amounts[id]);
    return amount > 0 ? amount : 1;
  };

  return order.map((id) => {
    const choosable = isChoosable(id);
    const sources = [id, ...allLeaders.get(id)!].filter(isChoosable);
    const others = sources.filter((source) => source !== id);
    const bound = choosable
      ? order.filter((other) => other === id || allLeaders.get(other)!.has(id))
      : [id];
    return {
      id,
      amount: Math.max(...sources.map(chosenAmount)),
      minAmount: Math.max(1, ...others.map(chosenAmount)),
      isRequired: isRequired(id),
      follows: choosable ? [] : (leaders.get(id) ?? []),
      max: strictest(bound.map((other) => resolveMaxAmount(bookableOf(other)))),
      maxPerBooking: strictest(
        bound.map((other) => resolvePerBookingLimit(bookableOf(other))),
      ),
    };
  });
}

/**
 * The chosen `amounts` once `removedIds` are taken out, with `cart` as it is
 * then: an add-on taken out starts at 1 again, also where another brings it
 * along, and so does one that only came along with it.
 */
export function amountsAfterRemoval(
  amounts: Record<string, number>,
  removedIds: string[],
  cart: CheckoutPosition[],
): Record<string, number> {
  return Object.fromEntries(
    cart
      .filter(({ id }) => id in amounts && !removedIds.includes(id))
      .map(({ id }) => [id, amounts[id]!]),
  );
}

/** The positions of a date in one line, the lead first. */
export function cartLine(
  positions: { title: string; amount: number }[],
): string {
  const [lead, ...addons] = positions.map(({ title, amount }) =>
    amount > 1 ? `${amount} × ${title}` : title,
  );
  return addons.length > 0 ? `${lead} + ${addons.join(", ")}` : (lead ?? "");
}
