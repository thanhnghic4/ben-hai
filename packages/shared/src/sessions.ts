import type { AttendanceStatus, SessionType, SheetStatus } from './enums';

/**
 * ════════════════════════════════════════════════════════════════
 *  THE ACADEMIC YEAR — THE SPINE, AND NOW SOMETHING YOU CAN SEE
 * ════════════════════════════════════════════════════════════════
 *
 * Every class, enrolment, session and score hangs off one of these, and until
 * now the only way to make one was a seed script. So a parish that reached
 * September of its second year had exactly one option: keep stretching the
 * first year's end date. That is what the calendar screen was showing —
 * eighty weeks in "2025-2026" — and it is why a catechist opening the weekly
 * review was handed every Sunday since the app was installed.
 *
 * WHO SEES WHICH YEARS. A catechist sees the CURRENT year and nothing else:
 * they teach a class that exists this year, they mark attendance for this
 * year, and last year's register is not theirs to browse. The academic board,
 * the admin and the parish priest see every year — that is what "xem toàn bộ
 * báo cáo" in the permission table has always meant.
 *
 * THERE IS EXACTLY ONE CURRENT YEAR. Setting a new one is a single
 * transaction that clears the flag everywhere else, because two current years
 * would make `currentYear()` — which every screen in the app leans on —
 * return whichever row the database felt like.
 */
export interface AcademicYearSummary {
  academicYearId: string;
  /** "2025-2026" */
  name: string;
  /** YYYY-MM-DD */
  startDate: string;
  /** YYYY-MM-DD */
  endDate: string;
  /**
   * 0 = Sunday … 6 = Saturday — the weekday every week of this year falls on,
   * derived from `startDate` when the year is created and never edited
   * afterwards. It is stored rather than re-derived on every read because it
   * is what `startDate`/`endDate` MEAN: the first and last of the weeks.
   */
  sessionWeekday: number;
  isCurrent: boolean;
  /**
   * When the year was closed, or null while it is still running.
   *
   * A closed year is an ARCHIVE: its sheets are locked, its calendar can no
   * longer be edited, and no attendance — not even an admin override — can be
   * written into it any more. It stays fully readable, because reading it is
   * the entire point of keeping it.
   */
  closedAt: string | null;
  /**
   * Sessions on this year's calendar. It is no longer possible for this to be
   * zero on a year created through the app — the calendar is built with the
   * year — but a year seeded before that is still out there, and a year with
   * no calendar cannot take attendance at all.
   */
  sessionCount: number;
  /** Of those, the weeks declared off. */
  cancelledCount: number;
  /**
   * The weeks that COUNT: sessions minus the ones declared off. The
   * denominator of every attendance score in the year, on the year's own row,
   * so nobody has to open the calendar to see whether it looks right.
   */
  countedWeeks: number;
  /**
   * Classes belonging to this year. Also zero on a brand-new year — classes
   * are per-year records, not carried over — and also worth warning about
   * before the year is made current.
   */
  classCount: number;
  term1ClosedAt: string | null;
  term2ClosedAt: string | null;
}

/**
 * ════════════════════════════════════════════════════════════════
 *  THE WEEKS OF A YEAR — PART OF THE YEAR, NOT A SCREEN BESIDE IT
 * ════════════════════════════════════════════════════════════════
 *
 * The attendance score is a fraction whose denominator is "how many weeks was
 * this child expected". That denominator used to be assembled separately from
 * the year it belongs to: an admin created a niên khóa on one screen and then
 * had to remember to go and draw its calendar on another. A year could sit
 * there for months with no weeks in it, and the first anyone knew was a
 * Sunday morning on which the whole parish was told there is no session.
 *
 * So the weeks now come WITH the year (see CreateAcademicYearDto), and this
 * type is what is left afterwards: the calendar as it stands, plus the ONE
 * part of it that stays editable.
 *
 * WHAT IS FIXED AND WHAT IS NOT:
 *
 *   Tuần bắt đầu, tuần kết thúc, thứ trong tuần — stated once, at creation,
 *   never editable. They are the shape of the year itself; moving them after
 *   classes have been marking attendance would silently add or remove weeks
 *   from every child's denominator.
 *
 *   Tuần nghỉ — editable at any time while the year is open. This is the half
 *   that MUST stay open: Tết is known in advance, a flood is not, and a break
 *   declared a fortnight late used to mean an unexplained absence on every
 *   report card in the parish with no way to take it back.
 *
 * THE PLAN IS PREVIEWED BEFORE IT IS APPLIED. Every week comes back with the
 * action it would take and how many sheets already exist on it, because
 * "turn this Sunday off" and "turn this Sunday off, and eleven classes have
 * already marked it" are different decisions and only the admin can make the
 * second one.
 *
 * NOTHING IS EVER DELETED. A week that is turned off is cancelled, not
 * removed — the sheets, the records and the audit trail hanging off it are
 * the parish's register, and a calendar edit must never be able to destroy
 * them.
 */

/** What applying the plan would do to one week. */
export type ScheduleWeekAction =
  /** No session on this date yet — one will be created. */
  | 'CREATE'
  /** Marked as a week off: the session is set to CANCELLED and stops scoring. */
  | 'CANCEL'
  /** It was CANCELLED and the plan no longer says so — it counts again. */
  | 'REOPEN'
  /** Already exactly as the plan describes. */
  | 'KEEP';

export interface SessionScheduleWeek {
  /** 1-based position in the plan, so the screen can say "tuần 12". */
  index: number;
  /** YYYY-MM-DD */
  date: string;
  /** null until the session exists. */
  sessionId: string | null;
  /** The type stored today; null when there is no session yet. */
  currentType: SessionType | null;
  /** true when this week is listed as a week off. */
  skipped: boolean;
  /** Why it is off. Mandatory for a skipped week — an unexplained gap in a register is worse than no gap. */
  reason: string | null;
  action: ScheduleWeekAction;
  /**
   * Attendance sheets already opened for this week.
   *
   * The reason the preview exists. Cancelling a week that has sheets does not
   * destroy them — it takes them out of the score — and that is a sentence the
   * admin has to read before pressing the button, not after.
   */
  sheetCount: number;
}

/**
 * A session inside the date range that does NOT fall on the plan's weekday —
 * a make-up class, a feast day moved to a Saturday.
 *
 * Reported and never touched. The plan describes a weekly rhythm; a session
 * somebody deliberately put outside it is not a mistake for the plan to
 * correct, and silently cancelling it would delete a decision.
 */
export interface SessionScheduleStray {
  sessionId: string;
  date: string;
  sessionType: SessionType;
  title: string | null;
  sheetCount: number;
}

export interface SessionSchedulePlan {
  academicYearId: string;
  academicYearName: string;
  /**
   * false while the plan is for a year that is not the current one — next
   * year's calendar, being adjusted in advance. The screen says so, because
   * turning off a week nobody is attending yet and turning off this Sunday
   * are two very different acts.
   */
  isCurrentYear: boolean;
  /**
   * Set once the year has been closed. A closed year's calendar is READ ONLY:
   * the screen still draws every week, and refuses to change any of them.
   */
  closedAt: string | null;
  /** The year's first week. Fixed at creation — echoed here, never an input. */
  startDate: string;
  /** The year's last week. Fixed at creation — echoed here, never an input. */
  endDate: string;
  /** 0 = Sunday … 6 = Saturday, the JavaScript convention used everywhere in this app. */
  weekday: number;
  weeks: SessionScheduleWeek[];
  strays: SessionScheduleStray[];
  totals: {
    create: number;
    cancel: number;
    reopen: number;
    keep: number;
    /**
     * WEEKS THAT WILL COUNT — the denominator of every attendance score for
     * this year. It is the number the whole screen exists to get right, so it
     * is computed by the server and not by arithmetic in a React component.
     */
    counted: number;
  };
  /** false for a preview, true once the plan has been written. */
  applied: boolean;
}

/**
 * ════════════════════════════════════════════════════════════════
 *  WHICH WEEKS HAVE ACTUALLY BEEN MARKED
 * ════════════════════════════════════════════════════════════════
 *
 * The class list answers "what do I do now"; this answers "what has been
 * done". They are deliberately separate screens (see ClassListScreen), and
 * this one was the half that did not exist — so a missing sheet from three
 * Sundays ago was invisible until it auto-locked with a whole class marked
 * absent.
 *
 * SCOPED LIKE EVERYTHING ELSE: a catechist sees the weeks of the classes they
 * run, the academic board sees all of them. The counts below are therefore
 * counts WITHIN THE CALLER'S SCOPE, never the parish total.
 */
export interface AttendanceWeekSummary {
  sessionId: string;
  /** The year these weeks belong to — the review screen shows one year at a time. */
  academicYearId: string;
  /** YYYY-MM-DD */
  date: string;
  sessionType: SessionType;
  title: string | null;
  cancelReason: string | null;
  /** The submission deadline frozen onto the session. */
  lockAt: string;
  /** true once lockAt has passed — everything still unmarked is now late, not pending. */
  pastDeadline: boolean;
  /** Classes in the caller's scope. The denominator of the three counts below. */
  classCount: number;
  /** Sheets a person actually submitted. */
  submittedCount: number;
  /** Sheets opened and left unsubmitted. */
  openCount: number;
  /** Classes with no sheet at all — nobody opened the app for them that week. */
  missingCount: number;
}

/** One class's standing for one week. */
export interface AttendanceWeekClass {
  classGroupId: string;
  className: string;
  divisionName: string;
  sheetId: string | null;
  /** null means NO SHEET WAS EVER OPENED — which is not the same as everyone being absent. */
  status: SheetStatus | null;
  submittedAt: string | null;
  submittedByName: string | null;
  /** true when the system locked it because nobody submitted: the data is the all-absent default. */
  autoLocked: boolean;
  /** How the class was marked. null when there is no sheet. */
  counts: Record<AttendanceStatus, number> | null;
}

export interface AttendanceWeekDetail extends AttendanceWeekSummary {
  classes: AttendanceWeekClass[];
}
