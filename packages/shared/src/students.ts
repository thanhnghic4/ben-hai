import type { AttendanceScoreResult } from './scoring';
import type {
  AttendanceStatus,
  EnrollmentStatus,
  Gender,
  PersonStatus,
  SessionType,
  SheetStatus,
  StudentSacramentType,
} from './enums';

/**
 * ════════════════════════════════════════════════════════════════
 *  THE STUDENT ROSTER AND PROFILE CONTRACT
 * ════════════════════════════════════════════════════════════════
 *
 * Two audiences, one contract:
 *   - a catechist opens the roster of the class they run, to look a child up
 *   - the academic board opens any child in the parish, to fix something
 *
 * The DIFFERENCE between them is never expressed in these types. The server
 * filters by Enrollment before anything is serialised, so a catechist is
 * simply never sent a child from another class — there is nothing here for
 * the UI to hide, and therefore nothing it can forget to hide. See
 * ClassScopeService.
 *
 * What IS carried here is `canEdit` / `canViewContact`: two booleans the
 * server derives once and the screen renders from. The client must never
 * decide "is this an admin?" from a role string of its own — the same
 * question would then be answered in two places, and the screen's answer is
 * the one nobody tests.
 */

export interface StudentListItem {
  personId: string;
  publicCode: string;
  saintName: string;
  fullName: string;
  avatarUrl: string | null;
  gender: Gender;
  /** YYYY-MM-DD */
  dateOfBirth: string | null;
  /**
   * NULL means "chưa xếp lớp" — on the register, not yet in a class this
   * year. It is a real and ordinary state: a child added in August before
   * xếp lớp, or one brought back after a break. The register is a list of
   * PEOPLE; the class is a fact about one academic year hanging off them.
   */
  classGroupId: string | null;
  className: string | null;
  divisionName: string | null;
  enrollmentStatus: EnrollmentStatus | null;
}

export interface StudentListResponse {
  items: StudentListItem[];
  /** Same flag as on the profile — it drives "Thêm học viên" and xếp lớp here. */
  canManageRoster: boolean;
  /** Total matching rows, NOT the page size — the screen shows "50 / 1032". */
  total: number;
  page: number;
  pageSize: number;
}

/**
 * One academic year in a child's history.
 *
 * A year the child sat out is represented by its ABSENCE (there is no
 * SKIPPED status — see Enrollment). The profile screen detects the gap
 * between two consecutive years and renders "không theo học".
 */
export interface StudentYearRow {
  enrollmentId: string;
  academicYearId: string;
  academicYearName: string;
  classGroupId: string | null;
  className: string | null;
  divisionName: string | null;
  status: EnrollmentStatus;
  /** YYYY-MM-DD */
  effectiveFrom: string;
  effectiveTo: string | null;
  noteForYear: string | null;
  /**
   * Whether an adult ticked "phụ huynh đọc được nhận xét này".
   *
   * Carried on the STAFF payload as well as governing the parent one,
   * because a catechist reopening a note next March has to be able to see
   * that it is already published before they rewrite it.
   */
  noteForYearPublic: boolean;
  isCurrent: boolean;
}

/**
 * The three sacrament dates, or null for "chưa ghi nhận".
 *
 * DATES ONLY. The Sacrament table also holds place, minister and register
 * number — the things a certificate needs — and those are deliberately not
 * here: the profile answers "has this child been confirmed yet, and when",
 * which is the question a catechist actually asks, and reconciling against
 * the parish's paper books is a different job for a different screen. The
 * columns keep their values; this payload just does not carry them.
 */
export type StudentSacramentDates = Record<StudentSacramentType, string | null>;

export interface StudentProfilePayload {
  personId: string;
  publicCode: string;
  /**
   * The code on the PARENT's slip — a different secret from publicCode, and
   * the reason they are different is on Person.parentCode.
   *
   * Null for callers who may not see it. The population that may is exactly
   * the one that can already read the parent's phone number through the
   * logged endpoint (`canViewContact`): the child's own catechist and the
   * academic board. Widening it costs nothing they do not already hold, and
   * narrowing it to admins only would mean the homeroom catechist handing
   * out slips has to ask an admin for each one.
   */
  parentCode: string | null;
  saintName: string;
  fullName: string;
  avatarUrl: string | null;
  gender: Gender;
  dateOfBirth: string | null;
  status: PersonStatus;
  generalNote: string | null;

  /** Parent NAME and relation only. */
  parentName: string | null;
  parentRelation: string | null;
  /**
   * The two sensitive fields are NEVER in this payload — only whether they
   * exist at all, so the screen can offer the button that fetches them
   * through the logged endpoint instead of showing a dead one.
   * See StudentProfile and SensitiveAccessLog.
   */
  hasParentPhone: boolean;
  hasMedicalNote: boolean;

  currentClass: {
    classGroupId: string;
    className: string;
    divisionName: string;
  } | null;

  years: StudentYearRow[];
  sacraments: StudentSacramentDates;

  /** ADMIN/MANAGER. Decided by the server, rendered by the client. */
  canEdit: boolean;
  /**
   * Whether this caller may change WHO IS ON THE REGISTER: move the child to
   * another class, take them off it, delete the record.
   *
   * A separate flag from canEdit because the two really are different
   * permissions — the academic board edits a child's phone number, an admin
   * decides which class they sit in — and because the client must never
   * derive "is this an admin?" from a role string of its own. Ask once,
   * server-side, or the question gets two answers and the screen's is the one
   * nobody tests.
   */
  canManageRoster: boolean;
  /** True when this caller can read the parent phone with no reason typed. */
  canViewContact: boolean;
}

/** One session of the year, from one child's point of view. */
export interface StudentAttendanceRow {
  sessionId: string;
  /** YYYY-MM-DD */
  date: string;
  sessionType: SessionType;
  title: string | null;
  /**
   * The status ON RECORD. Null means no sheet was ever opened for this
   * child's class that week — which scores as ABSENT (the "absent by
   * default" rule) but must be SHOWN differently: "chưa điểm danh" is a
   * failure of the adults, not of the child, and hiding that behind a plain
   * "vắng" is how nobody ever finds out a class stopped taking attendance.
   */
  status: AttendanceStatus | null;
  /** What happened that day, if anyone wrote it down. Read-only here. */
  note: string | null;
  sheetId: string | null;
  sheetStatus: SheetStatus | null;
  /** false for CANCELLED sessions and for weeks outside this child's enrolment window. */
  scorable: boolean;
}

export interface StudentAttendanceHistory {
  personId: string;
  academicYearId: string;
  academicYearName: string;
  classGroupId: string | null;
  className: string | null;
  rows: StudentAttendanceRow[];
  /** Computed live from the rows with the year's ScoringConfig. Never stored. */
  score: AttendanceScoreResult;
  /** ADMIN/MANAGER only: may rewrite any row, with a reason, into the AuditLog. */
  canEdit: boolean;
}

/**
 * The response of the dedicated, LOGGED contact endpoint.
 * outOfScope mirrors what was written to SensitiveAccessLog, so the screen
 * can tell the caller their read was recorded as a break-glass access
 * rather than letting them find out later.
 */
export interface StudentContactPayload {
  parentName: string | null;
  parentRelation: string | null;
  parentPhone: string | null;
  altParentPhone: string | null;
  medicalNote: string | null;
  outOfScope: boolean;
}

/**
 * The outcome of a xếp lớp, per child.
 *
 * A per-row result rather than a count, because "đã xếp 47/50" is a sentence
 * nobody can act on. The three outcomes are the three things that actually
 * happen when an afternoon of class-sorting meets real data.
 */
export type AssignOutcome =
  /** Enrolled into the class for the first time this year. */
  | 'ENROLLED'
  /** Was in another class; that enrolment was closed and this one opened. */
  | 'TRANSFERRED'
  /** Already in this class on this date — nothing written. */
  | 'UNCHANGED';

export interface AssignStudentResult {
  personId: string;
  fullName: string;
  outcome: AssignOutcome;
  /** The class they came from, for a TRANSFERRED row. */
  fromClassName: string | null;
}

export interface AssignStudentsResponse {
  className: string;
  /** YYYY-MM-DD — the day the moves take effect. */
  effectiveFrom: string;
  results: AssignStudentResult[];
}

/**
 * What "xóa" did, said plainly enough to render.
 *
 * `deleted` is true only for the hard delete — a record created by mistake
 * with no history at all. Everything else is an archive, and the screen must
 * not tell somebody their child's four years of attendance were removed when
 * they were not.
 */
export interface RemovePersonResult {
  personId: string;
  fullName: string;
  deleted: boolean;
  /** Enrolments closed by an archive. Zero on a hard delete. */
  enrolmentsClosed: number;
  /** True when a login was switched off along with the person. */
  accountDisabled: boolean;
}
