import type {
  AttendanceMutationDto,
  AttendanceSheetPayload,
  AttendanceStatus,
  AttendanceSyncItemResult,
  AttendanceSyncResponse,
  MyClassSummary,
  OverrideAttendanceDto,
  StudySessionSummary,
} from '@benhai/shared';
import { api } from './api';
import {
  applyOverrideResult,
  applySyncResults,
  cacheSheetPayload,
  markSyncFailure,
  pendingFor,
  type LocalAttendance,
} from '../db/offline-db';

export const fetchMyClasses = () =>
  api<MyClassSummary[]>('/attendance/my-classes');

/**
 * ONLY the current week's session.
 *
 * The full calendar is deliberately not offered here: picking a week is a
 * different job (reviewing past attendance) and it belongs on its own screen.
 * A dropdown of fifty-five Sundays on the screen someone opens at 8am in a
 * churchyard is fifty-four chances to open the wrong one.
 */
export const fetchCurrentSession = () =>
  api<StudySessionSummary>('/sessions/current');

/**
 * Download a sheet and everything it needs, then cache it.
 *
 * This is THE step to do on WiFi. Everything after it — every tap, every
 * status change — is IndexedDB only. The screen refuses to open a sheet that
 * has not been through here, rather than half-working in the churchyard.
 */
export async function downloadSheet(
  classGroupId: string,
  sessionId?: string | null,
  options?: { overwriteLocalEdits?: boolean },
): Promise<AttendanceSheetPayload> {
  const payload = await api<AttendanceSheetPayload>('/attendance/open', {
    method: 'POST',
    body: JSON.stringify({ classGroupId, sessionId: sessionId ?? null }),
  });
  await cacheSheetPayload(payload, options);
  return payload;
}

export interface PushResult {
  pushed: number;
  stale: number;
}

/**
 * Push everything unsynced for one sheet in a SINGLE request.
 *
 * A partial failure leaves every row unsynced and bumps its attempt counter:
 * the batch is all-or-nothing on purpose. Marking some rows synced from a
 * request whose response never arrived would be the one bug nobody could
 * reconstruct afterwards.
 */
export async function pushSheet(sheetId: string): Promise<PushResult> {
  return pushRows(sheetId, await pendingFor(sheetId));
}

/**
 * ONE child, from their own card.
 *
 * The same request as a full sync with a batch of one — the server takes any
 * subset, and going through the identical path means the late/on-time rule,
 * the stale-write check and the write-back all behave exactly as they do for
 * the whole class. A separate "quick send" endpoint would be a second
 * implementation of the merge, and merges are where the bugs live.
 */
export async function pushStudent(
  sheetId: string,
  studentId: string,
): Promise<PushResult> {
  const row = await pendingFor(sheetId);
  return pushRows(
    sheetId,
    row.filter((r) => r.studentId === studentId),
  );
}

async function pushRows(
  sheetId: string,
  rows: LocalAttendance[],
): Promise<PushResult> {
  if (rows.length === 0) return { pushed: 0, stale: 0 };

  const mutations: AttendanceMutationDto[] = rows.map((r) => ({
    studentId: r.studentId,
    status: r.status,
    method: r.method,
    deviceCheckInAt: r.deviceCheckInAt,
    clockOffsetMs: r.clockOffsetMs,
    note: r.note,
    clientUpdatedAt: r.clientUpdatedAt,
  }));

  // Remember exactly what was sent for each student, so a row the catechist
  // re-tapped while the request was in flight is not marked synced.
  const sentAt = new Map(rows.map((r) => [r.studentId, r.clientUpdatedAt]));

  try {
    const res = await api<AttendanceSyncResponse>('/attendance/sync', {
      method: 'POST',
      body: JSON.stringify({ sheetId, mutations }),
    });
    await applySyncResults(sheetId, sentAt, res.results);

    return {
      pushed: res.results.filter((r) => r.outcome !== 'SKIPPED_STALE').length,
      stale: res.results.filter((r) => r.outcome === 'SKIPPED_STALE').length,
    };
  } catch (error) {
    await markSyncFailure(sheetId, error instanceof Error ? error.message : String(error));
    throw error;
  }
}

/**
 * Submit. Pushes first, deliberately: submitting a sheet while edits are
 * still queued on the phone would freeze the class at whatever the server
 * happened to have, and the catechist would never find out which children
 * were missing.
 */
export async function submitSheet(
  sheetId: string,
): Promise<AttendanceSheetPayload> {
  await pushSheet(sheetId);
  const payload = await api<AttendanceSheetPayload>(
    `/attendance/sheets/${sheetId}/submit`,
    { method: 'POST' },
  );
  await cacheSheetPayload(payload);
  return payload;
}

/**
 * ════════════════════════════════════════════════════════════════
 *  THE ADMIN/MANAGER CORRECTION OF A CLOSED SHEET
 * ════════════════════════════════════════════════════════════════
 *
 * ONLINE, IMMEDIATELY, AND ONE CHILD AT A TIME — the opposite of everything
 * else in this file, on purpose.
 *
 * `/attendance/sync` refuses a sheet that has been chốt or khóa, whoever is
 * asking: privilege must not short-circuit that check, or a manager's
 * ordinary queue would rewrite a closed sheet with no trail. The override
 * endpoint is the other door — it takes a mandatory reason and writes an
 * AuditLog row before it answers — and it is reached only from here.
 *
 * Which means this write CANNOT be queued offline. It is sent the moment the
 * reason is typed, and only what the server accepted is written to
 * IndexedDB (see applyOverrideResult). A failure leaves the local cache
 * exactly as it was, showing what the server still holds.
 *
 * THE NOTE IS CARRIED THROUGH UNCHANGED. The server replaces the record
 * wholesale, so omitting the note would silently erase what the catechist
 * wrote in the room that morning — and nobody correcting a status is asking
 * for that.
 */
export async function overrideStudent(
  sheetId: string,
  studentId: string,
  status: AttendanceStatus,
  reason: string,
  note: string | null,
): Promise<AttendanceSyncItemResult> {
  const body: OverrideAttendanceDto = {
    studentId,
    status,
    note,
    /*
      No deviceCheckInAt and no clockOffsetMs: this edit is typed at a desk
      days after the session, so there is no check-in to record and no
      device clock to correct. Inventing a timestamp here would file a
      correction as though someone had stood in the room and watched it.
    */
    clientUpdatedAt: new Date().toISOString(),
    reason,
  };

  const result = await api<AttendanceSyncItemResult>(
    `/attendance/sheets/${sheetId}/override`,
    { method: 'POST', body: JSON.stringify(body) },
  );

  // The server's status, not the requested one — the two are the same today,
  // and writing back what was asked for rather than what was stored is how
  // that stops being true without anyone noticing.
  await applyOverrideResult(sheetId, studentId, result.status, note);
  return result;
}
