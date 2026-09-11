import { AttendanceStatus, SheetStatus } from './enums';

/**
 * ════════════════════════════════════════════════════════════════
 *  THE MANUAL-ATTENDANCE CONTRACT — SHARED BY BOTH SIDES
 * ════════════════════════════════════════════════════════════════
 *
 * Phase 1 is manual attendance only. QR scanning is phase 2 and deliberately
 * absent here: `AttendanceMethod.QR` exists in the enum so no migration is
 * needed later, but nothing in this file produces it.
 *
 * Everything below is either a PURE FUNCTION or a TYPE. No I/O, no clock
 * reads.
 *
 * ═══ THE CLOCK NO LONGER DECIDES ANYTHING ═══
 *
 * There used to be a rule here that downgraded a PRESENT tapped after
 * `onTimeUntil` into LATE, with a way for the catechist to overrule it. Both
 * are gone. The status stored is the status the catechist chose, always.
 *
 * Why: the catechist is standing in the room and the clock is not. A child
 * who arrives at 08:20 because the family Mass ran long is present, and a
 * child who strolls in at 08:20 is late — the same timestamp, two different
 * records, and only a person can tell them apart. Software that overruled
 * that judgement produced an argument the catechist had to win twice, which
 * is worse than no automation at all.
 *
 * The times are still SNAPSHOTTED onto every session (see StudySession).
 * They are historical fact, they cost nothing to keep, and QR check-in in
 * phase 2 will need them. Nothing reads them to change a status.
 */

/** The four statuses, in the order they are offered on screen. */
export const ATTENDANCE_STATUS_ORDER: AttendanceStatus[] = [
  AttendanceStatus.PRESENT,
  AttendanceStatus.LATE,
  AttendanceStatus.ABSENT_EXCUSED,
  AttendanceStatus.ABSENT,
];

/** Statuses that mean the child was physically there — these carry a check-in time. */
export function isPresenceStatus(status: AttendanceStatus): boolean {
  return status === AttendanceStatus.PRESENT || status === AttendanceStatus.LATE;
}

/**
 * Whether a sheet is still open to the ORDINARY attendance path.
 *
 * This deliberately takes no account of who is asking. An admin editing a
 * submitted or locked sheet does NOT come through here — they go through the
 * override path, which demands a reason and writes an AuditLog entry. Letting
 * privilege short-circuit this check would let a manager's ordinary sync
 * quietly rewrite a locked sheet with no trail, which is the one thing the
 * audit requirement exists to prevent.
 *
 * `now` is a PARAMETER: a sheet whose lockAt has passed is locked whether or
 * not any cron job has run. The auto-lock job writes the flag for reporting;
 * correctness does not depend on it having fired. That matters, because the
 * job does not exist yet — and a sheet that stays editable for a week because
 * a job died is far worse than one that locks a minute early.
 */
export function isSheetEditable(
  status: SheetStatus,
  /** StudySession.lockAt — the deadline frozen when the session was created. */
  lockAt: string | Date,
  now: Date,
): boolean {
  const deadline = lockAt instanceof Date ? lockAt : new Date(lockAt);
  if (now.getTime() > deadline.getTime()) return false;
  return status === SheetStatus.OPEN;
}

// ─────────────────────────────────────────────────────────────────
//  PAYLOADS
// ─────────────────────────────────────────────────────────────────

/** One class the signed-in user may take attendance for. */
export interface MyClassSummary {
  classGroupId: string;
  name: string;
  divisionName: string;
  studentCount: number;
  /** true = homeroom catechist (huynh truong chu nhiem) of this class. */
  isPrimary: boolean;
}

export interface StudySessionSummary {
  sessionId: string;
  /** YYYY-MM-DD */
  date: string;
  sessionType: string;
  title: string | null;
  /**
   * Why this week is off, when sessionType is CANCELLED.
   *
   * Carried on the summary rather than left in the database: a screen that
   * shows a greyed-out Sunday and cannot say why is a screen that gets a
   * phone call. It is null for every session that is actually held.
   */
  cancelReason: string | null;
  startAt: string;
  onTimeUntil: string;
  qrUntil: string;
  lockAt: string;
}

export interface AttendanceRosterEntry {
  studentId: string;
  publicCode: string;
  saintName: string;
  fullName: string;
  avatarUrl: string | null;
  status: AttendanceStatus;
  note: string | null;
  /** Server-side last write, so a returning phone can tell whose edit is newer. */
  clientUpdatedAt: string | null;
}

/**
 * EVERYTHING the phone needs to run attendance with no network at all.
 * Downloaded on WiFi before Sunday; after that the app touches only IndexedDB.
 */
export interface AttendanceSheetPayload {
  sheetId: string;
  sessionId: string;
  classGroupId: string;
  className: string;
  date: string;
  sessionType: string;
  title: string | null;
  startAt: string;
  onTimeUntil: string;
  qrUntil: string;
  lockAt: string;
  status: SheetStatus;
  autoLocked: boolean;
  /** Editable through the ordinary path: OPEN and before lockAt. Same for everyone. */
  canEdit: boolean;
  /** ADMIN/MANAGER only — may edit a SUBMITTED or LOCKED sheet, straight into the AuditLog. */
  canOverride: boolean;
  /**
   * The server's clock at the moment of this response. The phone stores
   * serverTime - Date.now() as clockOffsetMs and sends it back with every
   * mutation, so lateness is judged on server time even offline.
   */
  serverTime: string;
  roster: AttendanceRosterEntry[];
}

export type AttendanceSyncOutcome =
  /** Stored exactly as sent. The server does not second-guess a status. */
  | 'APPLIED'
  /** Ignored: another catechist has a newer edit for this child. */
  | 'SKIPPED_STALE';

export interface AttendanceSyncItemResult {
  studentId: string;
  /** What the server actually stored. Authoritative — the phone overwrites its copy with this. */
  status: AttendanceStatus;
  outcome: AttendanceSyncOutcome;
  message?: string;
}

export interface AttendanceSyncResponse {
  sheetId: string;
  sheetStatus: SheetStatus;
  serverTime: string;
  results: AttendanceSyncItemResult[];
}

export interface AttendanceSummary {
  total: number;
  counted: Record<AttendanceStatus, number>;
  /** Students still on the "absent by default" value nobody has touched. */
  untouched: number;
}

/**
 * ════════════════════════════════════════════════════════════════
 *  THE EDIT HISTORY OF ONE CHILD'S ATTENDANCE
 * ════════════════════════════════════════════════════════════════
 *
 * The AuditLog was always written and never READ by anybody without database
 * access, which made "ai sửa điểm danh của con tôi?" a question with an
 * answer nobody in the parish could reach. This is that answer, in the app.
 *
 * READABLE BY THE WHOLE TEAM, not only the people who can write it. The
 * catechist of a class cannot override a chốt sheet — but they are the person
 * who will be asked about it on Sunday, and being unable to see that the
 * office moved a child from vắng to có mặt on Tuesday is how a register stops
 * being trusted. Scoped like every other read of a child (see
 * assertCanReadStudent): a catechist sees the children they teach this year,
 * the office and the priest see everyone.
 *
 * ONE ENTRY PER EDIT, newest first. `from` is null when the record did not
 * exist yet — an override on a sheet nobody ever opened materialises it, and
 * "was: nothing" is the honest thing to show rather than inventing ABSENT.
 */
export interface AttendanceAuditEntry {
  id: string;
  /** When the edit was made — NOT the date of the session it changed. */
  at: string;
  /** The session that was changed, and the class the child sat in that day. */
  sessionId: string;
  /** YYYY-MM-DD */
  date: string;
  className: string;
  from: AttendanceStatus | null;
  to: AttendanceStatus | null;
  /**
   * Whoever typed it, if they typed one. Optional since the reason box is
   * (see overrideAttendanceSchema) — the entry is the record, the sentence
   * is a courtesy.
   */
  reason: string | null;
  /** The account that made the change. Null only if that account has been deleted. */
  actorName: string | null;
  actorRole: string | null;
}

export interface AttendanceAuditHistory {
  personId: string;
  entries: AttendanceAuditEntry[];
}
