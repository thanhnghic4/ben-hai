import { SheetStatus, isSheetEditable } from '@benhai/shared';

/**
 * What is NOT tested here any more: the on-time/late rule.
 *
 * It is gone, not untested. The clock no longer changes a status — the
 * catechist's choice is stored as given (see attendance.ts). There is no
 * decision left to pin down, and a test asserting that a value survives being
 * passed through would only describe the plumbing.
 */

describe('isSheetEditable', () => {
  const lockAt = '2026-09-12T16:59:59Z'; // 23:59 Saturday, Vietnam time

  it('is editable while OPEN and before the deadline', () => {
    expect(isSheetEditable(SheetStatus.OPEN, lockAt, new Date('2026-09-06T02:00:00Z')))
      .toBe(true);
  });

  it('is not editable once submitted', () => {
    expect(
      isSheetEditable(SheetStatus.SUBMITTED, lockAt, new Date('2026-09-06T02:00:00Z')),
    ).toBe(false);
  });

  it('is not editable past the deadline even if nothing marked it LOCKED', () => {
    // The auto-lock cron does not exist yet. Correctness must not wait for it.
    expect(
      isSheetEditable(SheetStatus.OPEN, lockAt, new Date('2026-09-13T01:00:00Z')),
    ).toBe(false);
  });
});
