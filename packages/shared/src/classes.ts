import type { EnrollmentRole } from './enums';

/**
 * ════════════════════════════════════════════════════════════════
 *  LỚP HỌC — THE THING EVERY OTHER RECORD HANGS OFF, AND THE ONE
 *  NOBODY COULD MAKE
 * ════════════════════════════════════════════════════════════════
 *
 * A class belongs to exactly ONE academic year: "Thiếu Nhi 1" in 2025-2026
 * and in 2026-2027 are two different records, because their children and
 * their huynh trưởng are different people. That is right, and it has a
 * consequence nobody had built for — EVERY SEPTEMBER NEEDS A NEW SET OF
 * CLASSES, and until now the only thing in the world that could create one
 * was the development seed script.
 *
 * So a parish reaching its second year had a year it could create, a calendar
 * it could draw, children it could enrol — and nowhere to put any of them.
 *
 * TWO SHAPES OF THE SAME ROW, and they answer different questions:
 *
 *   MyClassSummary (attendance.ts) — "which classes may I open on Sunday",
 *   scoped to the caller, carrying the student count and whether they are the
 *   primary catechist. It is the Sunday-morning list.
 *
 *   ManagedClass (here) — "what classes does this year have", every one of
 *   them, with who is assigned and whether the row can still be removed. It
 *   is the desk list, and only the people who run the register see it.
 */
export interface ManagedClass {
  classGroupId: string;
  academicYearId: string;
  name: string;
  divisionId: string;
  divisionName: string;
  /** Within its ngành. Ties break on name, so a class never jumps around. */
  displayOrder: number;
  /** Children enrolled today. */
  studentCount: number;
  /** Huynh trưởng and dự trưởng currently posted to it. */
  catechistCount: number;
  /**
   * The names of those catechists, already assembled — a class with nobody
   * on it is the single most useful thing this list can tell an admin in
   * August, and it must not take a second request per row to find out.
   */
  catechistNames: string[];
  /**
   * ════════════════════════════════════════════════════════════════
   *  WHY THIS FLAG EXISTS INSTEAD OF A DELETE BUTTON
   * ════════════════════════════════════════════════════════════════
   *
   * true only when NOTHING has ever hung off this class: no enrolment, past
   * or present, and no attendance sheet. That is the one case where deleting
   * is honest — a row typed by mistake five minutes ago.
   *
   * Everything else is the parish register. A class with one October sheet in
   * it is the reason a child's attendance can be explained at all, and no
   * screen in this app may offer a button that destroys that.
   */
  deletable: boolean;
}

/** A ngành: Chiên Con, Ấu Nhi, Thiếu Nhi, Nghĩa Sĩ, Hiệp Sĩ. */
export interface DivisionSummary {
  divisionId: string;
  name: string;
  displayOrder: number;
}

/**
 * The classes of one year, plus the ngành to file them under.
 *
 * Sent together because the screen needs both to draw anything at all, and a
 * class list that arrives before its divisions is a list of rows labelled
 * with a uuid.
 */
export interface ManagedClassList {
  academicYearId: string;
  academicYearName: string;
  isCurrentYear: boolean;
  /** A closed year's classes are read-only, like everything else in it. */
  closedAt: string | null;
  divisions: DivisionSummary[];
  classes: ManagedClass[];
}

/** One person posted to a class, as the management list reports them. */
export interface ClassStaffMember {
  personId: string;
  saintName: string;
  fullName: string;
  role: EnrollmentRole;
  isPrimary: boolean;
}
