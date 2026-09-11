/**
 * ════════════════════════════════════════════════════════════════
 *  THE WEEKS OF A YEAR, COUNTED ON THE PHONE
 * ════════════════════════════════════════════════════════════════
 *
 * The server owns this arithmetic (year-calendar.ts) and always will — what
 * it computes is the denominator of every attendance score, and nothing here
 * is ever sent as a fact.
 *
 * This copy exists for ONE screen: the form that creates a year. There is no
 * year yet, so there is nothing to ask the server about, and an admin typing
 * "06/09/2026 → 27/06/2027" needs to see the forty weeks that produces and
 * tick Tết off inside them BEFORE pressing create. The alternative is
 * creating the year blind and fixing the breaks afterwards, which is the
 * two-visit workflow this whole restructuring exists to remove.
 *
 * UTC ARITHMETIC ON PURPOSE. A YYYY-MM-DD is a calendar date, not an instant;
 * stepping it through local midnight puts a phone on the wrong side of a
 * daylight-saving boundary and drops or repeats a week. Vietnam has no DST,
 * but the person testing this in another country is real.
 */

/** A hard bound, mirroring MAX_WEEKS on the server. A typo-catcher, not a rule. */
export const MAX_WEEKS = 200;

/** Every date from `start` to `end` inclusive, one week apart. */
export function enumerateWeeks(start: string, end: string): string[] {
  if (!isDate(start) || !isDate(end) || start > end) return [];

  const dates: string[] = [];
  const cursor = new Date(`${start}T00:00:00Z`);
  const last = new Date(`${end}T00:00:00Z`);
  while (cursor <= last && dates.length <= MAX_WEEKS) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 7);
  }
  return dates;
}

/** 0 = Sunday … 6 = Saturday. Same convention as the server and the DTO. */
export function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

function isDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}
