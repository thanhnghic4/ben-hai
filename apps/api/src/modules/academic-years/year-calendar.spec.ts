import { SessionType } from '@benhai/shared';
import { enumerateWeekdays, MAX_WEEKS, resolveAction } from './year-calendar';

/**
 * These two functions decide HOW MANY WEEKS A YEAR HAS and what happens to
 * each of them — the denominator under every attendance score in the parish.
 * They are pure, so the rule is pinned down here rather than reasoned about
 * over a database in March.
 */

describe('enumerateWeekdays', () => {
  it('includes both endpoints when they fall on the weekday', () => {
    // 2025-09-07 and 2025-09-28 are both Sundays.
    expect(enumerateWeekdays('2025-09-07', '2025-09-28', 0)).toEqual([
      '2025-09-07',
      '2025-09-14',
      '2025-09-21',
      '2025-09-28',
    ]);
  });

  it('starts at the first matching weekday inside the range', () => {
    // Wednesday to Wednesday: the first Sunday is the 7th.
    expect(enumerateWeekdays('2025-09-03', '2025-09-17', 0)).toEqual([
      '2025-09-07',
      '2025-09-14',
    ]);
  });

  it('handles a weekday other than Sunday', () => {
    // The parish has moved the lesson to a Saturday before; the DTO carries
    // the weekday for exactly that reason.
    expect(enumerateWeekdays('2025-09-01', '2025-09-20', 6)).toEqual([
      '2025-09-06',
      '2025-09-13',
      '2025-09-20',
    ]);
  });

  it('returns nothing when the range is too short to contain the weekday', () => {
    // Monday to Wednesday contains no Sunday. The caller turns this into a
    // "check the weekday" error rather than writing an empty calendar.
    expect(enumerateWeekdays('2025-09-01', '2025-09-03', 0)).toEqual([]);
  });

  it('crosses a year boundary without losing a week', () => {
    expect(enumerateWeekdays('2025-12-21', '2026-01-11', 0)).toEqual([
      '2025-12-21',
      '2025-12-28',
      '2026-01-04',
      '2026-01-11',
    ]);
  });

  it('builds a calendar longer than one school year', () => {
    // The bound is a typo-catcher, not a rule about how long a year may be:
    // a parish whose calendar runs eighteen months must not be refused.
    expect(enumerateWeekdays('2025-09-07', '2027-04-25', 0).length).toBe(termWeeks());
  });

  it('stops rather than looping forever on an absurd range', () => {
    // '2035' typed for '2026'. Bounded in the function as well as rejected by
    // the caller: an unbounded loop is the failure that takes the server down
    // instead of returning an error.
    const dates = enumerateWeekdays('2025-01-05', '2045-01-05', 0);
    expect(dates.length).toBe(MAX_WEEKS + 1);
  });

  /** Sundays from 2025-09-07 to 2027-04-25 inclusive. */
  function termWeeks(): number {
    let count = 0;
    for (
      let d = new Date('2025-09-07T00:00:00Z');
      d <= new Date('2027-04-25T00:00:00Z');
      d.setUTCDate(d.getUTCDate() + 7)
    ) {
      count += 1;
    }
    return count;
  }
});

describe('resolveAction', () => {
  const held = { sessionType: SessionType.REGULAR, cancelReason: null };
  const off = { sessionType: SessionType.CANCELLED, cancelReason: 'Tết' };

  it('creates a week that has no session yet', () => {
    expect(resolveAction(null, false, null)).toBe('CREATE');
    expect(resolveAction(null, true, 'Tết')).toBe('CREATE');
  });

  it('leaves a held week alone when the plan still holds it', () => {
    expect(resolveAction(held, false, null)).toBe('KEEP');
  });

  it('cancels a held week the plan marks off', () => {
    expect(resolveAction(held, true, 'Tết')).toBe('CANCEL');
  });

  it('brings a cancelled week back when the plan no longer skips it', () => {
    // The break that got moved. Without this the week could be turned off and
    // never turned on again, which is the mirror image of the original bug.
    expect(resolveAction(off, false, null)).toBe('REOPEN');
  });

  it('leaves an already-cancelled week alone when the reason is unchanged', () => {
    expect(resolveAction(off, true, 'Tết')).toBe('KEEP');
  });

  it('treats a reworded reason as a real edit', () => {
    // The reason is what a parent is shown next to their child's missing
    // week, so rewording it must appear in the preview rather than sneak in.
    expect(resolveAction(off, true, 'Nghỉ Tết Nguyên đán')).toBe('CANCEL');
  });

  it('counts a cancelled week with no reason as needing the reason written', () => {
    // Sessions cancelled before this screen existed have no reason at all.
    const legacy = { sessionType: SessionType.CANCELLED, cancelReason: null };
    expect(resolveAction(legacy, true, 'Tết')).toBe('CANCEL');
  });
});
