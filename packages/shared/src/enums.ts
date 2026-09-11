/**
 * Enums shared between the backend and the frontend.
 *
 * DESIGN DECISION: use a const object + union type instead of a TypeScript
 * `enum`, and persist to the database as varchar instead of a native
 * Postgres enum. Reason: adding a new value (a new AttendanceStatus, say)
 * is then just an edit to this file, not an ALTER TYPE inside a migration —
 * an operation TypeORM handles very messily.
 *
 * Exceptions: Gender and Term use native enums because they will never change.
 */

export const Gender = {
  MALE: 'MALE',
  FEMALE: 'FEMALE',
} as const;
export type Gender = (typeof Gender)[keyof typeof Gender];

export const PersonStatus = {
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE',
} as const;
export type PersonStatus = (typeof PersonStatus)[keyof typeof PersonStatus];

export const CatechistLevel = {
  HUYNH_TRUONG: 'HUYNH_TRUONG',
  DU_TRUONG: 'DU_TRUONG',
} as const;
export type CatechistLevel =
  (typeof CatechistLevel)[keyof typeof CatechistLevel];

export const UserRole = {
  /** System config, granting/revoking roles, closing a term. Keep this group as small as possible. */
  ADMIN: 'ADMIN',
  /** Manager: every operation on every class — but NEVER touches configuration. */
  MANAGER: 'MANAGER',
  /** Catechist (huynh truong / du truong): only the class they are assigned to. */
  CATECHIST: 'CATECHIST',
  /** Parish priest, youth-group head: reads everything, changes nothing. */
  OBSERVER: 'OBSERVER',
} as const;
export type UserRole = (typeof UserRole)[keyof typeof UserRole];

export const EnrollmentRole = {
  STUDENT: 'STUDENT',
  HUYNH_TRUONG: 'HUYNH_TRUONG',
  DU_TRUONG: 'DU_TRUONG',
} as const;
export type EnrollmentRole =
  (typeof EnrollmentRole)[keyof typeof EnrollmentRole];

export const EnrollmentStatus = {
  ENROLLED: 'ENROLLED',
  COMPLETED: 'COMPLETED',
  RETAINED: 'RETAINED',
  DROPPED_OUT: 'DROPPED_OUT',
  TRANSFERRED_OUT: 'TRANSFERRED_OUT',
} as const;
export type EnrollmentStatus =
  (typeof EnrollmentStatus)[keyof typeof EnrollmentStatus];

/**
 * FOUR statuses, and LATENESS CARRIES NO REASON.
 *
 * There used to be LATE_EXCUSED and LATE_UNEXCUSED, split by whether the
 * catechist accepted the child's explanation. Both are gone, because the
 * split described a decision nobody actually makes that way: if the lateness
 * was outside the child's control, the catechist marks them PRESENT and the
 * matter ends there. What remains — LATE — is the catechist's own judgement
 * that the child turned up late and it counts against them.
 *
 * The consequence worth stating: marking a child LATE is now a deliberate
 * act, not a bureaucratic one. There is no reason box to fill in, so nothing
 * pushes a catechist into typing a justification for a decision they have
 * already made, and nothing lets a typed sentence quietly change a status.
 */
export const AttendanceStatus = {
  PRESENT: 'PRESENT',
  LATE: 'LATE',
  ABSENT_EXCUSED: 'ABSENT_EXCUSED',
  /** The DEFAULT for every attendance record. */
  ABSENT: 'ABSENT',
} as const;
export type AttendanceStatus =
  (typeof AttendanceStatus)[keyof typeof AttendanceStatus];

export const ATTENDANCE_STATUS_LABEL: Record<AttendanceStatus, string> = {
  PRESENT: 'Có mặt',
  LATE: 'Đi trễ',
  ABSENT_EXCUSED: 'Vắng có phép',
  ABSENT: 'Vắng không phép',
};

export const AttendanceMethod = {
  MANUAL: 'MANUAL',
  QR: 'QR',
} as const;
export type AttendanceMethod =
  (typeof AttendanceMethod)[keyof typeof AttendanceMethod];

export const SheetStatus = {
  /** The catechist is taking attendance; edits are unrestricted. */
  OPEN: 'OPEN',
  /** The catechist has submitted — they can no longer edit it. */
  SUBMITTED: 'SUBMITTED',
  /** Past lockAt — only ADMIN/MANAGER may edit, and every edit goes to AuditLog. */
  LOCKED: 'LOCKED',
} as const;
export type SheetStatus = (typeof SheetStatus)[keyof typeof SheetStatus];

export const SessionType = {
  REGULAR: 'REGULAR',
  SPECIAL: 'SPECIAL',
  /** Holiday / Tet break — EXCLUDED FROM EVERY ATTENDANCE-SCORE CALCULATION. */
  CANCELLED: 'CANCELLED',
} as const;
export type SessionType = (typeof SessionType)[keyof typeof SessionType];

export const Term = {
  TERM_1: 'TERM_1',
  TERM_2: 'TERM_2',
} as const;
export type Term = (typeof Term)[keyof typeof Term];

export const NoteType = {
  STUDENT_NOTE: 'STUDENT_NOTE',
  CATECHIST_EVALUATION: 'CATECHIST_EVALUATION',
} as const;
export type NoteType = (typeof NoteType)[keyof typeof NoteType];

export const SacramentType = {
  BAPTISM: 'BAPTISM',
  FIRST_COMMUNION: 'FIRST_COMMUNION',
  CONFIRMATION: 'CONFIRMATION',
  MARRIAGE: 'MARRIAGE',
  OTHER: 'OTHER',
} as const;
export type SacramentType =
  (typeof SacramentType)[keyof typeof SacramentType];

export const SACRAMENT_LABEL: Record<SacramentType, string> = {
  BAPTISM: 'Rửa tội',
  FIRST_COMMUNION: 'Rước lễ',
  CONFIRMATION: 'Thêm sức',
  MARRIAGE: 'Hôn phối',
  OTHER: 'Khác',
};

/**
 * The three that belong on a catechism student's record, in the order the
 * parish receives them. MARRIAGE and OTHER stay in the enum — they apply to
 * catechists, and the register has to be able to hold them — but they are
 * not part of a child's profile.
 */
export const STUDENT_SACRAMENTS = [
  SacramentType.BAPTISM,
  SacramentType.FIRST_COMMUNION,
  SacramentType.CONFIRMATION,
] as const;

export type StudentSacramentType = (typeof STUDENT_SACRAMENTS)[number];
