/**
 * How dates and times are written on screen — in ONE place.
 *
 * `YYYY-MM-DD` is how dates travel (it sorts, it compares as a string, it is
 * unambiguous in a payload) and it is exactly how nobody in the parish reads
 * a date. Every screen shows `DD/MM/YYYY`.
 *
 * Each screen used to carry its own little formatter, or none at all, which
 * is how "Buổi 2026-08-23" ended up next to "23/08/2026" two screens apart.
 */

/** `2026-08-23` → `23/08/2026`. Returns the input unchanged if it is not a date. */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return d && m && y ? `${d}/${m}/${y}` : iso;
}

/**
 * An ISO timestamp as HH:MM in Vietnam.
 *
 * The timezone is pinned, not taken from the device: a phone left on another
 * timezone would otherwise show a session starting at 01:00, and the person
 * reading it has no reason to suspect their own clock settings.
 */
export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  });
}
