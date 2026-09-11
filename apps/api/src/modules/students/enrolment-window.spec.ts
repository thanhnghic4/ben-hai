import { closeForTransfer, covers, maxDate, previousDay } from './enrolment-window';

/**
 * These decide WHICH CLASS'S SHEET A CHILD APPEARS ON for every Sunday of the
 * year. The assertions below are written as the question a person actually
 * asks — "is em X on 4A's sheet on 12/10?" — because that is the thing that
 * goes wrong, and a test on the string dates alone would pass while the
 * roster was drawing two of the same child.
 */

describe('previousDay', () => {
  it('steps back one day', () => {
    expect(previousDay('2026-09-05')).toBe('2026-09-04');
  });

  it('crosses a month boundary', () => {
    expect(previousDay('2026-09-01')).toBe('2026-08-31');
  });

  it('crosses a year boundary', () => {
    expect(previousDay('2026-01-01')).toBe('2025-12-31');
  });

  it('handles a leap day', () => {
    expect(previousDay('2028-03-01')).toBe('2028-02-29');
  });
});

describe('a transfer between classes', () => {
  // The child joined 4A in September and moves to 4B on 1 December.
  const oldWindow = {
    effectiveFrom: '2026-09-06',
    effectiveTo: closeForTransfer('2026-12-01'),
  };
  const newWindow = { effectiveFrom: '2026-12-01', effectiveTo: null };

  it('keeps the child on the OLD class for the Sundays they sat there', () => {
    // The whole reason a transfer is not an UPDATE of class_group_id.
    expect(covers(oldWindow, '2026-10-11')).toBe(true);
    expect(covers(newWindow, '2026-10-11')).toBe(false);
  });

  it('moves them to the NEW class from the effective date', () => {
    expect(covers(oldWindow, '2026-12-06')).toBe(false);
    expect(covers(newWindow, '2026-12-06')).toBe(true);
  });

  it('never has both classes claiming the same day', () => {
    for (const date of ['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02']) {
      const both = [oldWindow, newWindow].filter((w) => covers(w, date)).length;
      expect([date, both]).toEqual([date, 1]);
    }
  });
});

describe('a transfer on the SAME DAY the child was enrolled', () => {
  /*
    THE CORRECTION CASE, and the bug this file was extracted for: an admin
    picks 4A by mistake at 9am and moves the child to 4B at 9:05. Clamping the
    old window to the day it opened left [today, today] beside [today, …], so
    the child appeared on BOTH sheets that Sunday.
  */
  const sameDay = '2026-09-06';
  const oldWindow = {
    effectiveFrom: sameDay,
    effectiveTo: closeForTransfer(sameDay),
  };
  const newWindow = { effectiveFrom: sameDay, effectiveTo: null };

  it('leaves the mistaken class claiming no day at all', () => {
    expect(covers(oldWindow, sameDay)).toBe(false);
    expect(covers(oldWindow, '2026-09-13')).toBe(false);
  });

  it('puts the child on exactly one roster that Sunday', () => {
    const both = [oldWindow, newWindow].filter((w) => covers(w, sameDay)).length;
    expect(both).toBe(1);
  });
});

describe('archiving clamps, because it is the opposite case', () => {
  /*
    "Em nghỉ từ tháng 11" is entered in January, and the leaving date can be
    EARLIER than an enrolment that started later. maxDate is what stops the
    window inverting there — an inverted window would take the child off the
    sheets they actually did sit, which for an archive is a loss rather than a
    correction.
  */
  it('never ends a window before it began', () => {
    const started = '2026-11-01';
    const leftOn = '2026-10-15';
    const window = { effectiveFrom: started, effectiveTo: maxDate(started, leftOn) };
    expect(window.effectiveTo).toBe('2026-11-01');
    expect(covers(window, '2026-11-01')).toBe(true);
  });

  it('uses the leaving date when it is the later of the two', () => {
    expect(maxDate('2026-09-06', '2026-11-15')).toBe('2026-11-15');
  });
});
