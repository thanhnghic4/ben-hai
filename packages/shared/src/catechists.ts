import type {
  CatechistLevel,
  EnrollmentRole,
  Gender,
  PersonStatus,
  UserRole,
} from './enums';

/**
 * ════════════════════════════════════════════════════════════════
 *  THE CATECHIST REGISTER — WHO TEACHES, AND WHO MAY SIGN IN
 * ════════════════════════════════════════════════════════════════
 *
 * ONE audience: the academic board and the admin. Unlike the student roster,
 * which every catechist reads for their own class, this contract is never
 * served to a CATECHIST at all — the endpoints behind it are role-gated, so
 * there is no "what may I see" to express in these types.
 *
 * THE PERSON AND THE ACCOUNT ARE TWO DIFFERENT THINGS, and this file keeps
 * them apart on purpose. A du truong who helps on Sundays and never opens
 * the app is a catechist with `account: null`; deactivating somebody's login
 * does not retire them from the register, and retiring them does not by
 * itself close the login. Merging the two into one "active" flag would mean
 * the day the board marks a leaver INACTIVE is the day their refresh token
 * quietly keeps working — or the reverse, that a lost phone forces a person
 * out of this year's history.
 */

/**
 * The login attached to a catechist, if there is one.
 *
 * NO HASH, NO TOKEN, NOTHING SECRET — the temporary password issued when an
 * account is created or reset travels exactly once, in the response to the
 * call that generated it (see TempPasswordPayload), and is never readable
 * again from anywhere.
 */
export interface CatechistAccountInfo {
  userId: string;
  username: string;
  role: UserRole;
  isActive: boolean;
  mustChangePassword: boolean;
  /** ISO timestamp, or null for an account nobody has ever signed into. */
  lastLoginAt: string | null;
}

export interface CatechistListItem {
  personId: string;
  saintName: string;
  fullName: string;
  gender: Gender;
  status: PersonStatus;
  level: CatechistLevel;
  phone: string | null;
  /** YYYY-MM-DD */
  joinedAt: string | null;
  /**
   * The classes held THIS academic year, already joined into one line by the
   * server ("Thiếu Nhi 1, Thiếu Nhi 3"), or null for nobody's class.
   *
   * Joined in SQL rather than sent as an array because the list renders it
   * as a single line and nothing else: a catechist with two classes is
   * common, one with five is not, and an array here would invite a screen to
   * start making layout decisions about a string.
   */
  classNames: string | null;
  /** null when this person has no login at all — which is normal, not a fault. */
  account: {
    username: string;
    role: UserRole;
    isActive: boolean;
  } | null;
}

export interface CatechistListResponse {
  items: CatechistListItem[];
  /**
   * ADMIN. Drives "Thêm huynh trưởng" on this screen, and it is the SERVER's
   * answer — the client deciding "is this an admin?" from a role string of
   * its own is the same question answered twice.
   */
  canManageRoster: boolean;
  total: number;
  page: number;
  pageSize: number;
}

/**
 * One class, in one academic year, that this person was assigned to.
 *
 * The whole history, newest first — a catechist who ran Thiếu Nhi 2 for
 * three years and moved to Nghĩa Sĩ has four rows, and the board reassigning
 * them next September needs to see that before deciding.
 */
export interface CatechistAssignmentRow {
  enrollmentId: string;
  academicYearId: string;
  academicYearName: string;
  isCurrentYear: boolean;
  /** Null for a catechist enrolled in a year with no class (the board itself). */
  classGroupId: string | null;
  className: string | null;
  divisionName: string | null;
  role: EnrollmentRole;
  /** true = homeroom catechist (huynh trưởng phụ trách lớp). */
  isPrimary: boolean;
  effectiveFrom: string;
  effectiveTo: string | null;
  /**
   * Whether this assignment is in force TODAY — the server compares the
   * window against its own clock so that the screen never has to. A phone
   * with a wrong date must not be able to show a finished assignment as live.
   */
  isActive: boolean;
  /** Children enrolled in that class right now. 0 for a past year's row. */
  studentCount: number;
}

export interface CatechistProfilePayload {
  personId: string;
  publicCode: string;
  saintName: string;
  fullName: string;
  gender: Gender;
  dateOfBirth: string | null;
  status: PersonStatus;
  generalNote: string | null;

  level: CatechistLevel;
  joinedAt: string | null;
  /**
   * The catechist's OWN phone, and it is not treated as sensitive.
   *
   * Deliberately unlike StudentProfile.parentPhone, which leaves the server
   * only through a logged endpoint. That protection exists for a family's
   * number held on a child's record; this is a colleague's work number,
   * already in the parish group chat, and putting it behind a break-glass
   * read would teach people that the warning means nothing.
   */
  phone: string | null;

  account: CatechistAccountInfo | null;
  assignments: CatechistAssignmentRow[];

  /** ADMIN/MANAGER: may edit the person and their class assignments. */
  canEdit: boolean;
  /**
   * ADMIN ONLY: may create the login, reset its password, change its role or
   * switch it off. A separate flag from canEdit because the two really are
   * different powers — the academic board runs the register, but handing out
   * the ability to sign in is the admin's alone.
   */
  canManageAccount: boolean;
  /**
   * Whether this caller may take somebody OFF the register — close every
   * posting, switch off the login, or delete a mistyped record.
   *
   * ADMIN only, and separate from canEdit for the reason spelled out on
   * StudentProfilePayload: the board recruits, the admin removes.
   */
  canManageRoster: boolean;
}

/**
 * The response to creating an account or resetting one.
 *
 * THE ONLY TIME A PASSWORD IS EVER RETURNED. It is generated by the server,
 * shown once on the admin's screen to be read out or written down, and never
 * stored anywhere it can be read back — the column holds an argon2 hash and
 * this payload is not cached by the client. Losing it means issuing another.
 */
export interface TempPasswordPayload {
  username: string;
  temporaryPassword: string;
}
