import { AttendanceStatus } from './enums';

/**
 * THE ATTENDANCE SCORING FORMULA
 *
 * Admin-configurable and versioned. Scores are NOT frozen into the database;
 * they are computed dynamically on read — except when an admin hits
 * "Close the term", which snapshots them.
 *
 * These are pure functions: they never touch the database and never read the
 * system clock. That makes the entire grading policy unit-testable, and when
 * the parish priest asks "why did my child get 7.5?", you can replay exactly
 * that calculation.
 */

export type ScoringPoints = Record<AttendanceStatus, number>;

export const DEFAULT_SCORING_POINTS: ScoringPoints = {
  PRESENT: 3,
  // One point, not three. A catechist who considers the lateness excusable
  // marks the child PRESENT — so a record that says LATE is already the
  // catechist's judgement that it counts against them. See AttendanceStatus.
  LATE: 1,
  ABSENT_EXCUSED: 2,
  ABSENT: 0,
};

export const DEFAULT_SCALE_TO = 10;

export interface ScoringConfigInput {
  points: ScoringPoints;
  scaleTo: number;
}

/** A session the student was ACTUALLY EXPECTED to attend. */
export interface ScorableSession {
  sessionId: string;
  status: AttendanceStatus;
}

export interface AttendanceScoreResult {
  earnedPoints: number;
  maxPoints: number;
  scaledScore: number;
  sessionCount: number;
  breakdown: Record<AttendanceStatus, number>;
}

/**
 * PITFALL 1: the denominator must follow the time the student was ACTUALLY
 *   enrolled. A student who leaves in November should only be measured over
 *   the sessions in [enrollment.effectiveFrom, enrollment.effectiveTo].
 *   Using the year's total session count scores them 0 for sessions where
 *   they were no longer a student at all.
 *
 * PITFALL 2: a CANCELLED session (holiday / Tet) must not enter the denominator.
 *
 * Both pitfalls are handled by the caller — this function only accepts an
 * ALREADY-FILTERED list of sessions. See `selectScorableSessions` below.
 */
export function calculateAttendanceScore(
  sessions: ScorableSession[],
  config: ScoringConfigInput,
): AttendanceScoreResult {
  const breakdown: Record<AttendanceStatus, number> = {
    PRESENT: 0,
    LATE: 0,
    ABSENT_EXCUSED: 0,
    ABSENT: 0,
  };

  let earnedPoints = 0;
  for (const s of sessions) {
    breakdown[s.status] += 1;
    earnedPoints += config.points[s.status] ?? 0;
  }

  const maxPerSession = Math.max(...Object.values(config.points));
  const maxPoints = sessions.length * maxPerSession;

  // No sessions at all (a late enrolment, or a newly opened class) → 0, not NaN.
  const scaledScore =
    maxPoints > 0
      ? round2((earnedPoints / maxPoints) * config.scaleTo)
      : 0;

  return {
    earnedPoints,
    maxPoints,
    scaledScore,
    sessionCount: sessions.length,
    breakdown,
  };
}

export interface SessionWindow {
  sessionId: string;
  /** The session date, as YYYY-MM-DD. */
  date: string;
  isCancelled: boolean;
}

export interface EnrollmentWindow {
  /** YYYY-MM-DD */
  effectiveFrom: string;
  /** YYYY-MM-DD; null means still enrolled. */
  effectiveTo: string | null;
}

/**
 * Select the sessions a student was expected to attend, handling both
 * pitfalls above. Comparing YYYY-MM-DD strings is safe and sidesteps
 * timezone trouble entirely — that is why these are strings, not Dates.
 */
export function selectScorableSessions(
  allSessions: SessionWindow[],
  enrollment: EnrollmentWindow,
  statusBySessionId: Map<string, AttendanceStatus>,
): ScorableSession[] {
  return allSessions
    .filter((s) => !s.isCancelled)
    .filter((s) => s.date >= enrollment.effectiveFrom)
    .filter((s) => !enrollment.effectiveTo || s.date <= enrollment.effectiveTo)
    .map((s) => ({
      sessionId: s.sessionId,
      // No record means an unexcused absence, matching the
      // "absent by default" rule in the specification.
      status: statusBySessionId.get(s.sessionId) ?? AttendanceStatus.ABSENT,
    }));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * The device's clock, corrected by the offset measured while it still had
 * connectivity, giving the real moment a mark was made.
 *
 * Nothing judges a status by it any more (see attendance.ts). It is recorded
 * because "when was this written down" is a fact worth keeping — an
 * all-absent sheet filled in at 23:50 on Saturday reads very differently from
 * one filled in during the lesson.
 */
export function resolveServerCheckInAt(
  deviceCheckInAt: Date,
  clockOffsetMs: number,
): Date {
  return new Date(deviceCheckInAt.getTime() + clockOffsetMs);
}

