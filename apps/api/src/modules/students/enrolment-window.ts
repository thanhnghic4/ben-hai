/**
 * ════════════════════════════════════════════════════════════════
 *  THE DATED WINDOW — PURE, BECAUSE IT DECIDES WHOSE SHEET A CHILD IS ON
 * ════════════════════════════════════════════════════════════════
 *
 * Every roster in this app is resolved AS OF THE SESSION'S DATE:
 *
 *     effective_from <= date AND (effective_to IS NULL OR effective_to >= date)
 *
 * See ClassScopeService.resolveClassRosterIds and AttendanceService.loadRoster.
 * So these two functions are not date arithmetic — they are the rule that
 * decides which class's sheet a child appears on for every Sunday of the
 * year, and getting either wrong puts a child on two rosters or on none.
 *
 * Kept pure and tested for the same reason scoring.ts is: it is replayable,
 * and the answer can be pinned down in a test rather than argued about while
 * looking at a class list in March.
 */

/** YYYY-MM-DD, one day earlier. String maths, so no timezone can move it. */
export function previousDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Where a TRANSFERRED-OUT window ends when the child moves on `moveDate`.
 *
 * The day BEFORE the move, always — and deliberately NOT clamped to the day
 * the window opened.
 *
 * ═══ WHY NOT CLAMPED ═══
 * Clamping looks safer and is the bug. A child enrolled into 4A this morning
 * and moved to 4B this afternoon — the ordinary "I picked the wrong class"
 * correction — would get a 4A window of [today, today] alongside a 4B window
 * of [today, …]. Both satisfy the roster query for today, so the child
 * appears on TWO sheets that Sunday and two catechists mark them.
 *
 * Left unclamped, 4A's window ends before it began. Every date comparison in
 * the app then reads it as "covered no session", which is precisely what is
 * true: that posting never spanned a Sunday. The row survives — it is the
 * record that the assignment was made and undone — but it claims nothing.
 *
 * Archiving a child is the OPPOSITE case and clamps on purpose: "em nghỉ từ
 * tháng 11" entered in January must not erase the months they did attend.
 * See StudentRosterService.archive.
 */
export function closeForTransfer(moveDate: string): string {
  return previousDay(moveDate);
}

/** The later of two YYYY-MM-DD dates. Used where a window must not invert. */
export function maxDate(a: string, b: string): string {
  return a > b ? a : b;
}

/**
 * Whether a window covers a given date — the same predicate the roster SQL
 * applies. Exported so a test can assert the thing that actually matters
 * ("is this child on 4A's sheet on 12/10?") rather than the string dates.
 */
export function covers(
  window: { effectiveFrom: string; effectiveTo: string | null },
  date: string,
): boolean {
  if (date < window.effectiveFrom) return false;
  return window.effectiveTo === null || date <= window.effectiveTo;
}
