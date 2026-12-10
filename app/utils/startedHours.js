/**
 * Whether bookers pay every started hour in full: an hour price with
 * `priceCountStartedHours`, as the backend prices it, and at least one
 * internal price that is billed by the hour (a Pauschalpreis is not).
 */
/**
 * Whether a price category is a flat rate, the price of the whole booking.
 * A day price with a fixed price is none: it counts every started 24 hours
 * in full (ECCdigital/tickets#811).
 */
export function isFlatRate(bookable, category) {
  return (
    !!category?.fixedPrice &&
    !category.external &&
    bookable?.priceType !== "per-day"
  );
}

/**
 * Whether bookers pay every started day in full: a day price with an
 * internal fixed price counts every started 24 hours from the booking's
 * begin, as the backend prices it.
 */
export function countsStartedDays(bookable) {
  return (
    bookable?.priceType === "per-day" &&
    (bookable.priceCategories || []).some(
      (category) => !category.external && !!category.fixedPrice,
    )
  );
}

export function countsStartedHours(bookable) {
  return (
    bookable?.priceType === "per-hour" &&
    !!bookable.priceCountStartedHours &&
    (bookable.priceCategories || []).some(
      (category) => !category.external && !category.fixedPrice,
    )
  );
}
