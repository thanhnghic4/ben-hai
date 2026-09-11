import { DateTime } from 'luxon';
import { SessionType, type ScheduleWeekAction } from '@benhai/shared';
import { APP_TZ } from '../sessions/session-factory.service';

/**
 * ════════════════════════════════════════════════════════════════
 *  THE CALENDAR ARITHMETIC — PURE, AND THEREFORE TESTABLE
 * ════════════════════════════════════════════════════════════════
 *
 * Kept out of YearCalendarService for the same reason scoring.ts is kept out
 * of the services: these functions decide how many weeks a year has and what
 * happens to each of them, which is the denominator of every attendance score
 * in the parish. No database, no clock — so the rule can be pinned down in a
 * test rather than argued about in March.
 *
 * It lives beside the academic year now, because the year is what owns its
 * weeks: `startDate`, `endDate` and `sessionWeekday` are columns on
 * academic_years, and this is the arithmetic that turns them into dates.
 *
 * See year-calendar.spec.ts.
 */

/**
 * A bound on the LOOP, not a policy about how long a year may be.
 *
 * It was 80 and briefly acted as a second fence: the academic year's own
 * dates already refused anything long, and 80 refused the rest. Both were
 * wrong — the parish decides how many Sundays its calendar has, not this
 * file. What is left is the thing a bound is actually for: a mistyped end
 * date ('2035' for '2026') must return an error rather than build four
 * hundred thousand weeks.
 */
export const MAX_WEEKS = 200;

/** What the plan already knows about a date, without needing the whole entity. */
export interface ExistingWeek {
  sessionType: SessionType;
  cancelReason: string | null;
}

/**
 * What applying the plan would do to one date.
 *
 * A cancelled week whose REASON changed is a CANCEL and not a KEEP: the
 * reason is what the parent is shown, so rewording it is a real edit and the
 * preview has to say so.
 */
export function resolveAction(
  current: ExistingWeek | null,
  skipped: boolean,
  reason: string | null,
): ScheduleWeekAction {
  if (!current) return 'CREATE';

  const isCancelled = current.sessionType === SessionType.CANCELLED;
  if (skipped) {
    return isCancelled && current.cancelReason === reason ? 'KEEP' : 'CANCEL';
  }
  return isCancelled ? 'REOPEN' : 'KEEP';
}

/**
 * Every YYYY-MM-DD in [start, end] that falls on `weekday` (0 = Sunday).
 *
 * Built with Luxon in the parish timezone rather than by adding 7×86400000 to
 * a Date: the arithmetic answer is right until the server runs in another
 * zone, and this is the list a whole year of scores is divided by.
 */
export function enumerateWeekdays(
  start: string,
  end: string,
  weekday: number,
): string[] {
  // Luxon: 1 = Monday … 7 = Sunday. The DTO uses JavaScript's 0 = Sunday.
  const target = weekday === 0 ? 7 : weekday;

  let cursor = DateTime.fromISO(start, { zone: APP_TZ });
  const last = DateTime.fromISO(end, { zone: APP_TZ });
  while (cursor <= last && cursor.weekday !== target) {
    cursor = cursor.plus({ days: 1 });
  }

  const dates: string[] = [];
  while (cursor <= last) {
    dates.push(cursor.toISODate() as string);
    cursor = cursor.plus({ weeks: 1 });
    // Bounded here as well as validated by the caller: an unbounded loop over
    // a mistyped end date is the one failure mode that takes the server down.
    if (dates.length > MAX_WEEKS) break;
  }
  return dates;
}

/** 0 = Sunday … 6 = Saturday, from a YYYY-MM-DD string. */
export function weekdayOf(date: string): number {
  return DateTime.fromISO(date, { zone: APP_TZ }).weekday % 7;
}
