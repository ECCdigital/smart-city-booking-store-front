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
  const title = typeof booking.title === "string" ? booking.title : "";
  return {
    id: String(booking.id),
    tenantId: booking.tenantId ?? null,
    title,
    // The objects booked, one per line; older answers name one `title`.
    bookableTitles: Array.isArray(booking.bookableTitles)
      ? booking.bookableTitles.filter(
          (entry) => typeof entry === "string" && entry.trim(),
        )
      : title
        ? [title]
        : [],
    timeBegin: Number.isFinite(booking.timeBegin) ? booking.timeBegin : null,
    timeEnd: Number.isFinite(booking.timeEnd) ? booking.timeEnd : null,
  };
}
