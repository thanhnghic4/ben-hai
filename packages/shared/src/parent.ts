import type { AttendanceScoreResult } from './scoring';
import type { AttendanceStatus, Gender, SessionType, Term } from './enums';

/**
 * ════════════════════════════════════════════════════════════════
 *  THE PARENT PORTAL CONTRACT — A SEPARATE, DELIBERATELY POORER API
 * ════════════════════════════════════════════════════════════════
 *
 * Everything here is served to somebody who is NOT signed in and never will
 * be: a parent who scanned the QR code on the slip sent home at the start of
 * the year. Access is a bearer capability — whoever holds the code is
 * treated as the parent — so the only defence that actually holds is HOW
 * LITTLE IS IN THESE TYPES.
 *
 * THIS FILE MUST NEVER IMPORT FROM students.ts, AND ParentPortalPayload MUST
 * NEVER BE ASSEMBLED BY REUSING StudentsService.getProfile(). The types look
 * similar enough that sharing them is a constant temptation, and the day
 * somebody adds a field to StudentProfilePayload for the academic board is
 * the day that field appears on a public page. Two payloads that drift apart
 * is the POINT, not a cost — the duplication is a firebreak.
 *
 * WHAT IS PERMANENTLY OUT, whatever a future ticket says:
 *   - parentPhone, altParentPhone, medicalNote (see StudentProfile)
 *   - Person.generalNote and the whole Note table (staff-written, and
 *     Note.isConfidential proves the table was never meant to be read here)
 *   - AttendanceRecord.note — written by a catechist about that morning,
 *     to other catechists
 *   - any id belonging to another child, any class roster, any staff name
 *
 * WHAT IS IN is either a fact the child already carries home (which Sunday
 * they were marked absent, what they scored) or a note an adult TICKED A BOX
 * to publish. That tick is the entire consent model — see `isPublic` on the
 * two note fields below.
 */

/** The child, as much of them as a public page is allowed to say. */
export interface ParentChildSummary {
  saintName: string;
  fullName: string;
  gender: Gender;
  /**
   * NO personId, and no publicCode either.
   *
   * personId is the key every authenticated endpoint takes, and handing it to
   * an anonymous page invites somebody to try it against them. publicCode is
   * worse: it is the attendance QR on the child's own card, and printing it
   * on a page the parent may forward would turn a forwarded screenshot into a
   * check-in credential. The parent portal addresses the child through the
   * session cookie alone.
   */
  className: string | null;
  divisionName: string | null;
  academicYearId: string;
  academicYearName: string;
}

/** One Sunday, as a parent reads it. */
export interface ParentAttendanceRow {
  /** YYYY-MM-DD */
  date: string;
  sessionType: SessionType;
  title: string | null;
  /**
   * Null means NO SHEET WAS EVER OPENED for this class that week.
   *
   * It is shown as "chưa điểm danh", never folded into "vắng", even though
   * the score treats it as an absence. A parent seeing "vắng" for a Sunday
   * their child attended will ring the catechist — and they would be right
   * to. The honest label is what keeps that phone call from happening.
   */
  status: AttendanceStatus | null;
  /** false for CANCELLED sessions and weeks outside the enrolment window. */
  scorable: boolean;
}

/** One term's exam result, with the catechist's remark ONLY if published. */
export interface ParentExamRow {
  term: Term;
  score: number;
  /**
   * Null when there is no remark AND when there is one that was not
   * published. The two are deliberately indistinguishable from out here: a
   * page that said "there is a remark you may not read" would generate
   * exactly the phone call the tick box exists to let the parish control.
   */
  note: string | null;
}

/** One academic year of this child's record. */
export interface ParentYearRow {
  academicYearId: string;
  academicYearName: string;
  className: string | null;
  isCurrent: boolean;
  /** Published year-end assessment, or null — same rule as ParentExamRow.note. */
  noteForYear: string | null;
  exams: ParentExamRow[];
}

export interface ParentPortalPayload {
  child: ParentChildSummary;
  rows: ParentAttendanceRow[];
  /**
   * Computed by the SAME pure functions as the catechist's screen and the
   * printed report (README decision #4). A parent portal that showed its own
   * number would be the one place the parish could not defend, because the
   * number a parent quotes back must be the number on the report card.
   */
  score: AttendanceScoreResult;
  years: ParentYearRow[];
}
