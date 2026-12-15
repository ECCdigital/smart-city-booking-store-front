/**
 * What was booked and when, read off a booking of the backend's answer to a
 * signed link: `{ title, bookableTitles, timeBegin, timeEnd }`. A date of a
 * series is named this way where the answer leaves its booking number out.
 *
 * @param {{ title?: string, bookableTitles?: string[], timeBegin?: number | null, timeEnd?: number | null } | null} booking
 */
export function readBookedDate(booking) {
  const title = typeof booking?.title === "string" ? booking.title : "";
  return {
    title,
    // The objects booked, one per line; older answers name one `title`.
    bookableTitles: Array.isArray(booking?.bookableTitles)
      ? booking.bookableTitles.filter(
          (entry) => typeof entry === "string" && entry.trim(),
        )
      : title
        ? [title]
        : [],
    timeBegin: Number.isFinite(booking?.timeBegin) ? booking.timeBegin : null,
    timeEnd: Number.isFinite(booking?.timeEnd) ? booking.timeEnd : null,
  };
}

/** The dates by time; those without one at the end, in the order given. */
export function sortedByTime(dates) {
  const beginOf = ({ timeBegin }) => timeBegin ?? Number.MAX_SAFE_INTEGER;
  return [...dates].sort((left, right) => beginOf(left) - beginOf(right));
}

/**
 * The booking as the backend names it to the page behind a signed link of a
 * mail: `{ id, tenantId, title, bookableTitles, timeBegin, timeEnd }`, read
 * into the fields the page shows. `null` for an answer that names none.
 *
 * @param {{ id?: string, tenantId?: string, title?: string, bookableTitles?: string[], timeBegin?: number | null, timeEnd?: number | null } | null} booking
 */
export function readLinkedBooking(booking) {
  if (!booking || typeof booking !== "object" || !booking.id) {
    return null;
  }
  return {
    id: String(booking.id),
    tenantId: booking.tenantId ?? null,
    ...readBookedDate(booking),
  };
}
