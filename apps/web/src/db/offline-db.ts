import Dexie, { type EntityTable } from 'dexie';
import {
  AttendanceMethod,
  AttendanceStatus,
  type AttendanceSheetPayload,
  type AttendanceSyncItemResult,
} from '@benhai/shared';

/**
 * ════════════════════════════════════════════════════════════════
 *  THE OFFLINE LAYER — THE MOST IMPORTANT PART OF THE APP
 * ════════════════════════════════════════════════════════════════
 *
 * Connectivity in the churchyard at 8am on a Sunday, with thirty people all
 * on 4G at once, is usually terrible. An app that needs the network to take
 * attendance will fail at exactly the moment it is needed most.
 *
 * The rule: WHILE TAKING ATTENDANCE, THE APP MAKES NO NETWORK CALLS AT ALL.
 * Every action writes to IndexedDB; the queue is pushed once connectivity
 * returns.
 */

export interface CachedStudent {
  id: string;
  publicCode: string; // the code on the QR card
  saintName: string;
  fullName: string;
  avatarUrl: string | null;
  classGroupId: string;
  /** Roster order as the server sorted it — by GIVEN name, the Vietnamese convention. */
  sortIndex: number;
}

export interface CachedSheet {
  sheetId: string;
  /**
   * WHO ON THIS DEVICE IS ALLOWED TO SEE THIS SHEET.
   *
   * A list, not a single id: two catechists share a class often enough, and
   * both of them downloading it on the parish's spare phone must leave both
   * able to open it. `sheetId` is the primary key, so the second download
   * would otherwise overwrite the first one's claim and lock them out of
   * their own class.
   *
   * `[LEGACY_OWNER]` marks a sheet cached before this field existed — see
   * version 4 below.
   */
  ownerUserIds: string[];
  sessionId: string;
  classGroupId: string;
  className: string;
  date: string;
  /** Snapshot from the server — used to judge on-time/late RIGHT ON THE CLIENT. */
  startAt: string;
  onTimeUntil: string;
  qrUntil: string;
  lockAt: string;
  status: 'OPEN' | 'SUBMITTED' | 'LOCKED';
  canEdit: boolean;
  canOverride: boolean;
  /**
   * The difference between the server clock and the device clock, measured
   * WHILE FETCHING DATA with connectivity available. A phone's clock CANNOT
   * be trusted to decide "late or not" — it may drift by minutes, or the user
   * may have set it by hand. The client stores both; the server reconstructs
   * the real time and decides.
   */
  clockOffsetMs: number;
  fetchedAt: string;
}

export interface LocalAttendance {
  /** Local key: `${sheetId}:${studentId}` */
  key: string;
  sheetId: string;
  studentId: string;
  status: AttendanceStatus;
  method: AttendanceMethod | null;
  deviceCheckInAt: string | null;
  /**
   * Frozen AT THE MOMENT OF THE TAP, not read at sync time. Re-opening the
   * sheet re-measures the offset, and a record synced days later must be
   * judged with the offset that was true when the catechist tapped.
   */
  clockOffsetMs: number | null;
  note: string | null;
  /**
   * WHAT THE SERVER LAST TOLD US THIS ROW WAS.
   *
   * Kept so an edit can be TAKEN BACK. Marking overwrites `status` in place —
   * one row per child, by design (see version 2 below) — which means that
   * without this the previous value is gone the instant a thumb lands, and
   * "hủy thay đổi" would have nothing to restore.
   *
   * Written only by the two places the server speaks: caching a downloaded
   * sheet, and applying a sync response. A local tap never touches it.
   *
   * undefined on rows cached before this field existed; the cancel button
   * hides itself rather than guessing a value to revert to.
   */
  serverStatus?: AttendanceStatus;
  serverNote?: string | null;
  serverClientUpdatedAt?: string | null;

  /** Drives the merge when two catechists take attendance for the same class. */
  clientUpdatedAt: string;
  /** 0 means it has not been pushed to the server successfully yet. */
  synced: 0 | 1;
  /** Retry bookkeeping, kept on the row itself — see the note on version 2 below. */
  syncAttempts: number;
  lastError: string | null;
}

const db = new Dexie('benhai-offline') as Dexie & {
  students: EntityTable<CachedStudent, 'id'>;
  sheets: EntityTable<CachedSheet, 'sheetId'>;
  attendance: EntityTable<LocalAttendance, 'key'>;
};

db.version(1).stores({
  students: 'id, publicCode, classGroupId, fullName',
  sheets: 'sheetId, classGroupId, date',
  attendance: 'key, sheetId, studentId, synced',
  syncQueue: '++id, sheetId, createdAt',
});

/**
 * VERSION 2 — THE SEPARATE SYNC QUEUE IS GONE, ON PURPOSE.
 *
 * A queue table appending one row per tap duplicates state that `attendance`
 * already holds, and grows without bound: a catechist correcting one child
 * four times queued four mutations for the same student, three of which the
 * server would then reject as stale. It also made "what does this phone think
 * right now" a question with two possible answers.
 *
 * Instead the queue IS `attendance` filtered on synced = 0 — one row per
 * student, the newest tap overwriting the last, with the retry bookkeeping
 * (syncAttempts / lastError) moved onto the row. Nothing is lost: the batch
 * pushed to the server is exactly the set of unsynced rows.
 *
 * `synced` is 0/1 rather than a boolean because IndexedDB cannot index
 * booleans — `where('synced').equals(false)` silently matches nothing, which
 * would leave a phone full of edits it believes it has already sent.
 */
db.version(2)
  .stores({
    students: 'id, publicCode, classGroupId, fullName',
    sheets: 'sheetId, classGroupId, date',
    attendance: 'key, sheetId, studentId, synced, [sheetId+synced]',
    syncQueue: null,
  })
  .upgrade((tx) =>
    tx
      .table<Record<string, unknown>>('attendance')
      .toCollection()
      .modify((row) => {
        row.synced = row.synced ? 1 : 0;
        row.clockOffsetMs = row.clockOffsetMs ?? null;
        row.syncAttempts = row.syncAttempts ?? 0;
        row.lastError = row.lastError ?? null;
      }),
  );

/**
 * VERSION 3 — HEAL THE TWO STATUSES THAT NO LONGER EXIST.
 *
 * `LATE_EXCUSED` and `LATE_UNEXCUSED` were merged into one `LATE` (decision
 * #6b). The SERVER was migrated; a phone was not, and had no reason to be —
 * `cacheSheetPayload` only overwrites the sheets somebody re-downloads, so a
 * class cached before the change kept the old strings in Dexie indefinitely.
 *
 * What that cost: every screen that colours a row by looking the STORED
 * status up in a four-key table got `undefined` back and crashed on the
 * first property read — a blank white page on the class list, from data
 * sitting quietly on the device since before the enum changed.
 *
 * THE SAME MAPPING AS THE SERVER MIGRATION, deliberately: `LATE_EXCUSED →
 * PRESENT` (both 3 points), `LATE_UNEXCUSED → LATE` (both 1 point). Not one
 * child's attendance score moves. Choosing a different mapping here would
 * make a phone and the server disagree about a Sunday that has already been
 * read out to a parent.
 *
 * `serverStatus` is rewritten too. It is what "hủy thay đổi" restores to, so
 * leaving a dead value there would put the undo button back exactly where
 * this crash came from.
 */
const RETIRED_STATUS: Record<string, AttendanceStatus> = {
  LATE_EXCUSED: AttendanceStatus.PRESENT,
  LATE_UNEXCUSED: AttendanceStatus.LATE,
};

db.version(3)
  .stores({
    students: 'id, publicCode, classGroupId, fullName',
    sheets: 'sheetId, classGroupId, date',
    attendance: 'key, sheetId, studentId, synced, [sheetId+synced]',
  })
  .upgrade((tx) =>
    tx
      .table<Record<string, unknown>>('attendance')
      .toCollection()
      .modify((row) => {
        const status = RETIRED_STATUS[row.status as string];
        if (status) row.status = status;
        const server = RETIRED_STATUS[row.serverStatus as string];
        if (server) row.serverStatus = server;
      }),
  );

/**
 * ════════════════════════════════════════════════════════════════
 *  VERSION 4 — THE CACHE BELONGS TO A PERSON, NOT TO THE DEVICE
 * ════════════════════════════════════════════════════════════════
 *
 * What was wrong: signing out deliberately does NOT clear IndexedDB (the
 * reason is in App.tsx and it is a good one — unsent marks must survive a
 * catechist signing out on the way home). But nothing in here recorded WHO
 * had downloaded a sheet, so the next person to sign in on that device
 * inherited the whole cache. On a shared phone that meant reading the names
 * and the attendance of children in a class you do not teach, and being able
 * to mark them.
 *
 * The server was never fooled — every attendance route checks the class
 * against the current user's enrolment and answers 403 (attendance.service:
 * openSheet, getSheet, sync, submit, override), so nothing could be written.
 * This was a leak at the display layer, which for a register of children is
 * quite bad enough.
 *
 * The fix is an owner list on the SHEET only. Students and attendance rows
 * are reached exclusively through a sheet, so scoping the one scopes all
 * three — and it avoids a trap: those two tables are keyed by studentId and
 * `sheetId:studentId`, shared by every catechist of the same class, so
 * stamping an owner on THEM would have one co-teacher's download evict the
 * other's.
 *
 * ── WHAT HAPPENS TO SHEETS ALREADY ON A PHONE ──
 *
 * They cannot be attributed: nothing was ever written down about who
 * fetched them. Hiding them outright would strand unsent marks — the exact
 * failure this whole layer exists to prevent — so they are tagged
 * `LEGACY_OWNER` and claimed by the FIRST account to sign in after the
 * upgrade (see setCacheOwner).
 *
 * That heuristic is right on the overwhelmingly common device — one phone,
 * one catechist — and on a shared one it is no worse than the behaviour it
 * replaces, once, at the upgrade boundary. From the next download onward
 * ownership is exact.
 */
export const LEGACY_OWNER = '*legacy';

db.version(4)
  .stores({
    students: 'id, publicCode, classGroupId, fullName',
    // multiEntry, so `where('ownerUserIds').equals(id)` matches a sheet whose
    // list CONTAINS that id.
    sheets: 'sheetId, classGroupId, date, *ownerUserIds',
    attendance: 'key, sheetId, studentId, synced, [sheetId+synced]',
  })
  .upgrade((tx) =>
    tx
      .table<Record<string, unknown>>('sheets')
      .toCollection()
      .modify((row) => {
        row.ownerUserIds = [LEGACY_OWNER];
      }),
  );

export { db };

/**
 * ════════════════════════════════════════════════════════════════
 *  WHO IS SIGNED IN, AS FAR AS THE CACHE IS CONCERNED
 * ════════════════════════════════════════════════════════════════
 *
 * A module variable, like the access token in lib/api.ts and for the same
 * reason: it describes the CURRENT session and must not outlive a reload.
 * App.tsx keeps it in step with `user` through one effect.
 *
 * null means nobody is signed in, and then nothing is readable. That is not
 * a state any screen renders in — the login screen is showing — but it is
 * the honest default, and a cache that reads as empty when asked by nobody
 * is a cache that cannot leak by accident.
 */
let cacheOwner: string | null = null;

export function getCacheOwner(): string | null {
  return cacheOwner;
}

/**
 * Point the cache at an account, and claim anything left unattributed by the
 * version 4 upgrade.
 *
 * Claiming is a local write and needs no network: a catechist who upgrades
 * the app and opens it on Sunday in the churchyard with no signal still
 * finds last night's sheet where they left it.
 */
export async function setCacheOwner(userId: string | null): Promise<void> {
  cacheOwner = userId;
  if (!userId) return;

  const legacy = await db.sheets.where('ownerUserIds').equals(LEGACY_OWNER).toArray();
  if (legacy.length === 0) return;

  await db.sheets.bulkPut(legacy.map((s) => ({ ...s, ownerUserIds: [userId] })));
}

/** Every sheet the signed-in account may open, newest first. */
export async function ownedSheets(): Promise<CachedSheet[]> {
  if (!cacheOwner) return [];
  const rows = await db.sheets.where('ownerUserIds').equals(cacheOwner).toArray();
  return rows.sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * One sheet, or undefined when it is not this account's to read.
 *
 * Deliberately indistinguishable from "not on this device": every caller
 * already handles that, and the two mean the same thing to the person
 * holding the phone — this is not yours to open here.
 */
export async function getOwnedSheet(sheetId: string): Promise<CachedSheet | undefined> {
  if (!cacheOwner) return undefined;
  const sheet = await db.sheets.get(sheetId);
  return sheet?.ownerUserIds.includes(cacheOwner) ? sheet : undefined;
}

/**
 * ⚠️ THE iOS TRAP — READ THIS BEFORE EDITING THIS FILE
 *
 * Safari DELETES IndexedDB after 7 days without a visit to the site. This app
 * is used exactly once a week — right on that boundary. If a catechist misses
 * one Sunday, opening the app the following week means ALL offline data is
 * GONE, at 8am, standing in the churchyard without decent connectivity.
 *
 * Two layers of defence:
 *  1. A PWA installed to the home screen is NOT subject to the 7-day limit.
 *     -> This is not a suggestion to the user but a VERIFIED SETUP STEP:
 *        detect that we are running inside a Safari tab, block entry to the
 *        attendance screen, and show illustrated "Add to Home Screen"
 *        instructions.
 *  2. navigator.storage.persist() after login.
 *
 * And most importantly: NEVER TRUST THE CACHE. On every launch, check whether
 * the class data has been downloaded; if not, fetch it again and say plainly
 * "do this step while you still have WiFi".
 */
export async function requestPersistentStorage(): Promise<boolean> {
  if (!navigator.storage?.persist) return false;
  if (await navigator.storage.persisted()) return true;
  return navigator.storage.persist();
}

export function isInstalledPWA(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    // iOS Safari exposes its own non-standard property.
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

export function isIOS(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent);
}

/** Check whether a class's data is ready for offline attendance. */
export async function isSheetReadyOffline(sheetId: string): Promise<boolean> {
  const sheet = await getOwnedSheet(sheetId);
  if (!sheet) return false;
  const count = await db.students
    .where('classGroupId')
    .equals(sheet.classGroupId)
    .count();
  return count > 0;
}

/**
 * Store everything a sheet needs for offline use. THE ONE NETWORKED STEP.
 *
 * Local edits that have not been pushed yet are PRESERVED: re-downloading the
 * sheet on the church WiFi must not wipe out the twenty children a catechist
 * already marked on 4G. Only synced rows are replaced by the server's copy.
 */
export async function cacheSheetPayload(
  payload: AttendanceSheetPayload,
  /**
   * THROW AWAY unsent local edits and take the server's version whole.
   *
   * Off by default, and it must stay that way: the ordinary download exists
   * so a catechist can pick up the latest roster WITHOUT losing what they
   * marked in the churchyard. This is the deliberate "start again from what
   * the office has" path, chosen by name on the class list.
   *
   * The overwrite happens AFTER the payload is in hand, in the same
   * transaction that writes it. A failed request therefore destroys nothing —
   * which would not be true of the obvious alternative, clearing the queue
   * first and then fetching.
   */
  { overwriteLocalEdits = false }: { overwriteLocalEdits?: boolean } = {},
): Promise<void> {
  const clockOffsetMs = new Date(payload.serverTime).getTime() - Date.now();
  const fetchedAt = new Date().toISOString();

  await db.transaction('rw', db.sheets, db.students, db.attendance, async () => {
    /**
     * ADDED to the owner list, never replacing it — `put` overwrites the
     * whole record, so the co-teacher who downloaded this class last week
     * would otherwise be locked out of it the moment their colleague opens
     * it on the same phone.
     *
     * LEGACY_OWNER is dropped on the way through: once a real account has
     * fetched this sheet, the "nobody knows whose this is" marker has been
     * answered and must not keep the sheet claimable by the next person.
     */
    const existing = await db.sheets.get(payload.sheetId);
    const owners = new Set(
      (existing?.ownerUserIds ?? []).filter((id) => id !== LEGACY_OWNER),
    );
    if (cacheOwner) owners.add(cacheOwner);

    await db.sheets.put({
      sheetId: payload.sheetId,
      ownerUserIds: [...owners],
      sessionId: payload.sessionId,
      classGroupId: payload.classGroupId,
      className: payload.className,
      date: payload.date,
      startAt: payload.startAt,
      onTimeUntil: payload.onTimeUntil,
      qrUntil: payload.qrUntil,
      lockAt: payload.lockAt,
      status: payload.status,
      canEdit: payload.canEdit,
      canOverride: payload.canOverride,
      clockOffsetMs,
      fetchedAt,
    });

    await db.students.bulkPut(
      payload.roster.map((r, index) => ({
        id: r.studentId,
        publicCode: r.publicCode,
        saintName: r.saintName,
        fullName: r.fullName,
        avatarUrl: r.avatarUrl,
        classGroupId: payload.classGroupId,
        sortIndex: index,
      })),
    );

    const pending = overwriteLocalEdits
      ? new Set<string>()
      : new Set(
          (
            await db.attendance
              .where('[sheetId+synced]')
              .equals([payload.sheetId, 0])
              .toArray()
          ).map((r) => r.key),
        );

    await db.attendance.bulkPut(
      payload.roster
        .map((r) => serverRowToLocal(payload.sheetId, r))
        .filter((row) => !pending.has(row.key)),
    );

    /**
     * THE ONE THING A REFRESH MUST DELETE: children the server no longer
     * lists for this class.
     *
     * bulkPut adds and overwrites but never removes, so a child moved to
     * another class in the middle of the year stayed on this phone forever —
     * still in the roster, still counted in the summary strip, still markable.
     * The server would reject a mutation naming them (assertStudentsInRoster),
     * so the catechist would tap, see it accepted locally, and find out on
     * sync that the whole batch failed.
     *
     * A row with UNSENT edits is spared. Losing an edit is worse than showing
     * a stale name, and the sync response is the honest place for that
     * conflict to surface.
     */
    const onRoster = new Set(payload.roster.map((r) => r.studentId));

    const staleRecords = (
      await db.attendance.where('sheetId').equals(payload.sheetId).toArray()
    ).filter(
      (row) =>
        !onRoster.has(row.studentId) &&
        (overwriteLocalEdits || row.synced === 1),
    );
    await db.attendance.bulkDelete(staleRecords.map((r) => r.key));

    const staleStudents = (
      await db.students.where('classGroupId').equals(payload.classGroupId).toArray()
    ).filter((s) => !onRoster.has(s.id));
    await db.students.bulkDelete(staleStudents.map((s) => s.id));
  });
}

function serverRowToLocal(
  sheetId: string,
  entry: AttendanceSheetPayload['roster'][number],
): LocalAttendance {
  return {
    key: `${sheetId}:${entry.studentId}`,
    sheetId,
    studentId: entry.studentId,
    status: entry.status,
    serverStatus: entry.status,
    serverNote: entry.note,
    serverClientUpdatedAt: entry.clientUpdatedAt,
    method: null,
    deviceCheckInAt: null,
    clockOffsetMs: null,
    note: entry.note,
    clientUpdatedAt: entry.clientUpdatedAt ?? new Date(0).toISOString(),
    synced: 1,
    syncAttempts: 0,
    lastError: null,
  };
}

/**
 * The device clock corrected by the offset measured while online.
 * Everything that asks "is it past 8:15 yet" must go through this, never
 * through Date.now() on its own.
 */
export function serverNow(clockOffsetMs: number): Date {
  return new Date(Date.now() + clockOffsetMs);
}

/**
 * Record one attendance action — touches IndexedDB ONLY, never the network.
 * This function must work with the phone in airplane mode.
 *
 * THE STATUS IS STORED AS CHOSEN. Nothing here re-decides it against a clock:
 * the catechist is in the room and the clock is not (see attendance.ts). The
 * check-in time is still written down, because when a mark was made is worth
 * knowing — it just does not change what the mark says.
 */
/**
 * Marking a child whose sheet is not on this device.
 *
 * A CLASS rather than a message, because the screen that catches it shows
 * the text and the screen speaks two languages — an Error carrying a
 * Vietnamese sentence would arrive on an English page as the one Vietnamese
 * sentence on it. What this module knows is WHAT went wrong; how to say it
 * belongs to whoever is rendering.
 *
 * In practice unreachable from the UI (the screen refuses to open a sheet it
 * has not cached), which is exactly why it must not go unnoticed if it ever
 * does happen.
 */
export class SheetNotCachedError extends Error {
  constructor() {
    super('sheet not cached on this device');
    this.name = 'SheetNotCachedError';
  }
}

export async function recordAttendanceLocally(
  sheetId: string,
  studentId: string,
  status: AttendanceStatus,
  extra?: { note?: string | null },
): Promise<AttendanceStatus> {
  const sheet = await getOwnedSheet(sheetId);
  if (!sheet) throw new SheetNotCachedError();

  /**
   * The row is REPLACED, not patched — so the server baseline has to be
   * carried across by hand. Without this, the first tap on a child wipes the
   * value "hủy thay đổi" exists to restore, and the undo is dead on precisely
   * the edits it is meant for.
   */
  const previous = await db.attendance.get(`${sheetId}:${studentId}`);

  const offset = sheet.clockOffsetMs;
  const now = new Date();
  const note = extra?.note?.trim() || null;

  /**
   * ════════════════════════════════════════════════════════════════
   *  A TAP THAT CHANGES NOTHING IS NOT A CHANGE
   * ════════════════════════════════════════════════════════════════
   *
   * Two ways to end up here having decided nothing:
   *
   *  1. Re-tapping the status a child already has — done constantly, to
   *     confirm out loud that yes, this one is present.
   *  2. Tapping back to what the server already holds, after a mis-tap.
   *
   * Either way there is nothing to send, and flagging the child "chưa đồng
   * bộ" for it is worse than merely untidy: the whole point of that flag is
   * that the office cannot see this row yet. Raise it for rows where that is
   * false often enough and people stop reading it.
   *
   * Case 2 also IS the undo: the row goes back to the server's baseline,
   * timestamp and all, exactly as "hủy thay đổi" would leave it.
   */
  const unchanged =
    previous?.synced === 1 && previous.status === status && previous.note === note;
  if (unchanged) return status;

  const backToServer =
    previous?.serverStatus !== undefined &&
    previous.serverStatus === status &&
    (previous.serverNote ?? null) === note;

  if (backToServer && previous) {
    await db.attendance.put({
      ...previous,
      status,
      note,
      method: null,
      deviceCheckInAt: null,
      clockOffsetMs: null,
      clientUpdatedAt: previous.serverClientUpdatedAt ?? new Date(0).toISOString(),
      synced: 1,
      syncAttempts: 0,
      lastError: null,
    });
    return status;
  }

  const carriesCheckIn =
    status !== AttendanceStatus.ABSENT && status !== AttendanceStatus.ABSENT_EXCUSED;

  const entry: LocalAttendance = {
    key: `${sheetId}:${studentId}`,
    sheetId,
    studentId,
    status,
    serverStatus: previous?.serverStatus,
    serverClientUpdatedAt: previous?.serverClientUpdatedAt,
    method: AttendanceMethod.MANUAL,
    deviceCheckInAt: carriesCheckIn ? now.toISOString() : null,
    clockOffsetMs: carriesCheckIn ? offset : null,
    note,
    clientUpdatedAt: now.toISOString(),
    synced: 0,
    syncAttempts: 0,
    lastError: null,
  };

  await db.attendance.put(entry);
  return status;
}

/** The rows waiting to be pushed for one sheet. This IS the sync queue. */
export function pendingFor(sheetId: string): Promise<LocalAttendance[]> {
  return db.attendance.where('[sheetId+synced]').equals([sheetId, 0]).toArray();
}

export function pendingCount(sheetId: string): Promise<number> {
  return db.attendance.where('[sheetId+synced]').equals([sheetId, 0]).count();
}

/**
 * Adopt the server's answer after a successful push.
 *
 * The server's status is written back as authoritative. A row the catechist
 * touched again while the request was in flight is left alone: its
 * clientUpdatedAt has moved past the one that was sent.
 */
export async function applySyncResults(
  sheetId: string,
  sentAt: Map<string, string>,
  results: AttendanceSyncItemResult[],
): Promise<void> {
  await db.transaction('rw', db.attendance, async () => {
    for (const result of results) {
      const key = `${sheetId}:${result.studentId}`;
      const row = await db.attendance.get(key);
      if (!row) continue;
      if (row.clientUpdatedAt !== sentAt.get(result.studentId)) continue;

      await db.attendance.put({
        ...row,
        status: result.status,
        // The server has just spoken: this IS the value to fall back to now.
        serverStatus: result.status,
        serverNote: row.note,
        serverClientUpdatedAt: row.clientUpdatedAt,
        synced: 1,
        syncAttempts: 0,
        lastError: null,
      });
    }
  });
}

export async function markSyncFailure(
  sheetId: string,
  message: string,
): Promise<void> {
  const rows = await pendingFor(sheetId);
  await db.attendance.bulkPut(
    rows.map((r) => ({
      ...r,
      syncAttempts: r.syncAttempts + 1,
      lastError: message,
    })),
  );
}

/** Local counts for the summary strip — computed from IndexedDB, no network. */
export async function summarise(sheetId: string) {
  const rows = await db.attendance.where('sheetId').equals(sheetId).toArray();
  const counted: Record<string, number> = {};
  for (const row of rows) {
    counted[row.status] = (counted[row.status] ?? 0) + 1;
  }
  return {
    total: rows.length,
    counted,
    present: rows.filter((r) => r.status !== AttendanceStatus.ABSENT).length,
    pending: rows.filter((r) => r.synced === 0).length,
  };
}

/**
 * TAKE BACK an edit that has not been sent yet.
 *
 * Restores the row to what the server last said it was and marks it synced —
 * which is true, because after this the two agree again. Nothing is sent and
 * nothing is deleted: the row must stay, or the child would vanish from a
 * sheet whose roster the server built.
 *
 * Only ever offered while `synced === 0`. Once an edit has reached the server
 * this is the wrong tool entirely — changing it back is a NEW decision, made
 * the ordinary way, and it goes up like any other so the record shows both.
 */
export async function discardLocalEdit(
  sheetId: string,
  studentId: string,
): Promise<AttendanceStatus | null> {
  const key = `${sheetId}:${studentId}`;
  const row = await db.attendance.get(key);
  if (!row || row.synced === 1 || row.serverStatus === undefined) return null;

  await db.attendance.put({
    ...row,
    status: row.serverStatus,
    note: row.serverNote ?? null,
    method: null,
    deviceCheckInAt: null,
    clockOffsetMs: null,
    clientUpdatedAt: row.serverClientUpdatedAt ?? new Date(0).toISOString(),
    synced: 1,
    syncAttempts: 0,
    lastError: null,
  });

  return row.serverStatus;
}

/**
 * ════════════════════════════════════════════════════════════════
 *  ADOPT AN ADMIN/MANAGER OVERRIDE
 * ════════════════════════════════════════════════════════════════
 *
 * An override is the one write on this screen that does NOT go through the
 * offline queue, and it must not pretend to.
 *
 * `recordAttendanceLocally` exists to let a thumb in a churchyard change a
 * record with no network and push it later. An override cannot work that
 * way: the server demands a reason and writes an AuditLog entry, and the
 * ordinary /attendance/sync endpoint refuses a sheet that is chốt or khóa by
 * design. A queued override would therefore sit on the phone as an edit that
 * can never leave it — the exact failure the amber banner exists to warn
 * about, arrived at deliberately.
 *
 * So the network call happens first, and this only writes down what the
 * server has ALREADY accepted. The row lands `synced: 1` with the server
 * baseline moved to match, which is the truth: after this the two agree, and
 * there is nothing to push and nothing to discard.
 */
export async function applyOverrideResult(
  sheetId: string,
  studentId: string,
  status: AttendanceStatus,
  note: string | null,
): Promise<void> {
  const key = `${sheetId}:${studentId}`;
  /**
   * The server's own clientUpdatedAt for this write is not returned (the
   * response carries the status, which is the part that can differ). Using
   * the local moment is safe because it is only ever a FALLBACK baseline,
   * and the next download replaces it with the server's value — but it must
   * be recorded as newer than whatever was there, or a later ordinary sync
   * of an unrelated row would compare against a timestamp from before the
   * correction.
   */
  const clientUpdatedAt = new Date().toISOString();

  await db.attendance.put({
    key,
    sheetId,
    studentId,
    status,
    serverStatus: status,
    serverNote: note,
    serverClientUpdatedAt: clientUpdatedAt,
    // An override is typed at a desk, days after the fact. There is no
    // check-in to record and no device clock to correct — see the same
    // reasoning in attendance.service.overrideForStudentSession.
    method: AttendanceMethod.MANUAL,
    deviceCheckInAt: null,
    clockOffsetMs: null,
    note,
    clientUpdatedAt,
    synced: 1,
    syncAttempts: 0,
    lastError: null,
  });
}
