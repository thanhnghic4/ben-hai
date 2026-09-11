import { useEffect, useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ATTENDANCE_STATUS_ORDER,
  AttendanceStatus,
  isPresenceStatus,
} from '@benhai/shared';
import {
  db,
  discardLocalEdit,
  getOwnedSheet,
  recordAttendanceLocally,
  SheetNotCachedError,
  type CachedSheet,
  type CachedStudent,
  type LocalAttendance,
} from '../db/offline-db';
import {
  downloadSheet,
  overrideStudent,
  pushSheet,
  pushStudent,
  submitSheet,
} from '../lib/attendance-api';
import { STATUS_COLOR, statusColor, ui } from '../lib/ui';
import type { ActionMenuItem } from '../lib/ActionMenu';
import { AppHeader } from '../lib/AppHeader';
import { Avatar } from '../lib/Avatar';
import { AttendanceHistorySheet } from '../lib/AttendanceHistory';
import { BottomSheet } from '../lib/BottomSheet';
import { AttendanceTable } from './AttendanceTable';
import { useIsWideScreen } from '../lib/breakpoints';
import { useHorizontalSwipe } from '../lib/use-swipe';
import { statusLabel, useT, type Translate } from '../lib/i18n';
import {
  ArrowLeftIcon,
  BookmarkIcon,
  CloseIcon,
  ForwardArrow,
  HistoryIcon,
  RefreshIcon,
  UploadIcon,
} from '../lib/icons';
import { formatDate } from '../lib/format';
import { matchesName } from '../lib/vn-text';
import { BackButton } from '../lib/buttons/BackButton';

/**
 * ════════════════════════════════════════════════════════════════
 *  THE ATTENDANCE SCREEN — MAKES NO NETWORK CALLS WHILE MARKING
 * ════════════════════════════════════════════════════════════════
 *
 * ONE CHILD AT A TIME, as a card. Not a list.
 *
 * A list of thirty rows on a phone means scrolling, and scrolling with a
 * thumb while looking up at a queue of children is how the wrong row gets
 * tapped. A card shows exactly one name at a time, in full, with buttons big
 * enough to hit without looking — and the position counter makes "did I do
 * that one already?" a question the screen answers instead of the catechist.
 *
 * Every tap writes to IndexedDB and nothing else. The only three buttons that
 * touch the network are Đồng bộ, Tải lại and Chốt, and each is an explicit,
 * deliberate press — never something that happens on its own while the
 * catechist is halfway through the class on 4G in a churchyard.
 *
 * Everyone starts ABSENT. Marking a child is a change from that default,
 * which fails safe: a child missed entirely reads as absent, and somebody
 * notices, rather than present, which nobody does.
 */

/**
 * A row whose edit is still only on this phone.
 *
 * Per child, not just as a total in the banner: "5 thay đổi chưa đồng bộ"
 * tells a catechist that something is unsent, not WHICH something. When the
 * count and the register disagree, the names are the only way to find out
 * where.
 *
 * A MARK, not a chip. It carries a title for the tooltip and a screen-reader
 * label, and it is never inside a control — see BookmarkIcon.
 */
function UnsyncedMark({ size = 16, t }: { size?: number; t: Translate }) {
  return (
    <span
      style={{ display: 'inline-flex', color: 'var(--warn-mark)', flexShrink: 0 }}
      title={t('att.unsyncedTitle')}
      role="img"
      aria-label={t('att.unsyncedShort')}
    >
      <BookmarkIcon size={size} />
    </span>
  );
}

type Mode =
  | { kind: 'card'; index: number }
  | { kind: 'review' }
  /**
   * THE WHOLE CLASS AT ONCE, editable in place — see AttendanceTable.
   *
   * A fourth mode rather than a variant of 'review', because it is not the
   * same screen laid out differently: review is a read-through before
   * submitting, and the table is a work surface. Keeping them apart means
   * the desktop can open on one and the phone on the other without either
   * having to pretend to be the other.
   */
  | { kind: 'table' }
  /**
   * ONE OR A FEW CHILDREN, FOUND BY NAME — the latecomer path.
   *
   * The card walk is built for the start of the session, when the whole class
   * is being marked in one pass. It is the wrong shape entirely for the child
   * who walks in at 08:40: paging through thirty cards to reach one name is
   * slower than the paper register, and the catechist is holding a phone in
   * one hand in the middle of a lesson.
   */
  | { kind: 'search' };

/**
 * ════════════════════════════════════════════════════════════════
 *  ONE PENDING ADMIN CORRECTION, WAITING FOR ITS REASON
 * ════════════════════════════════════════════════════════════════
 *
 * A status tap on a CLOSED sheet cannot be the whole decision the way it is
 * on an open one: the server will not take it without a reason, and the
 * reason is the point — it is what turns "somebody changed my child's
 * attendance" into an answerable question.
 *
 * So the tap opens this instead of writing anything, and the child, the old
 * status and the new one are carried along with it. The old status is here
 * because the confirmation has to be readable on its own: "Bình — đổi thành
 * Có mặt" is a different sentence when Bình is currently marked absent than
 * when somebody has just fat-fingered the wrong row.
 */
interface OverrideDraft {
  studentId: string;
  fullName: string;
  from: AttendanceStatus;
  to: AttendanceStatus;
  /**
   * The day's note, carried through UNTOUCHED — see overrideStudent. The
   * override replaces the whole record on the server, so the note has to
   * travel with it or correcting a status would erase what the catechist
   * wrote in the room.
   */
  note: string | null;
}

export function AttendanceScreen({
  sheetId,
  onBack,
  backLabel,
  onLogout,
}: {
  sheetId: string;
  onBack: () => void;
  /**
   * What the back button says. Defaults to the class list, because that is
   * where nearly every visit comes from — but a sheet reached from the weekly
   * review goes back THERE, and a button that named the wrong screen would be
   * the one thing on the header that lies.
   */
  backLabel?: string;
  onLogout: () => void;
}) {
  const t = useT();
  /**
   * WHETHER THE TABLE EXISTS ON THIS DEVICE AT ALL — see breakpoints.ts.
   *
   * A laptop or a tablet in landscape gets the table, and opens on it: the
   * question there is "what does this class say", and a grid answers it. A
   * phone, or a tablet in portrait, never sees the table — it opens on the
   * card walk and the switcher offers two views, not three.
   *
   * Tracked live rather than read once, because a tablet gets ROTATED. The
   * whole reason this is a hook and not a one-off measurement is that the
   * table has to disappear when the device turns portrait mid-session,
   * rather than leaving somebody on a view their screen cannot hold.
   */
  const wide = useIsWideScreen();
  const [mode, setMode] = useState<Mode>(() =>
    wide ? { kind: 'table' } : { kind: 'card', index: 0 },
  );
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [confirmingLogout, setConfirmingLogout] = useState(false);
  const [overrideDraft, setOverrideDraft] = useState<OverrideDraft | null>(null);
  /**
   * WHOSE HISTORY IS OPEN — the child, not a flag.
   *
   * Held here rather than in each row so that only ONE panel can ever be
   * open, and so the name it is titled with survives the row scrolling out
   * from under it.
   */
  const [historyFor, setHistoryFor] = useState<
    { studentId: string; fullName: string } | null
  >(null);

  /**
   * ════════════════════════════════════════════════════════════════
   *  WHOSE STATUS PANEL IS OPEN IN THE LIST — the child, by id
   * ════════════════════════════════════════════════════════════════
   *
   * Tapping a name in the list used to LEAVE the list: it jumped into the
   * card walk at that child, and getting back meant finding the switcher
   * again. That is the wrong trade for the thing the list is actually used
   * for — reading down the class and fixing the two or three rows that are
   * wrong. Two view changes per correction, and the reader loses their place
   * in a class of thirty every time.
   *
   * So the tap now opens the four status buttons OVER the list instead, and
   * the row is still there underneath when the panel goes down. The card walk
   * is still one tap away from inside the panel, for whoever actually wants
   * it (see `att.quick.openCard`) — it is offered rather than imposed.
   *
   * The ID alone, not a copy of the student or the record: the record is a
   * live Dexie query, and holding a snapshot of it here would leave the panel
   * showing a status the list beneath it has already moved past.
   */
  const [markingFor, setMarkingFor] = useState<string | null>(null);

  /**
   * `getOwnedSheet`, not `db.sheets.get`: a sheet left on this device by
   * whoever signed in before must not open for the person signing in now.
   * It comes back undefined, which this screen already renders as "chưa tải
   * về máy" — the same thing, from where the catechist is standing.
   */
  const sheet = useLiveQuery(() => getOwnedSheet(sheetId), [sheetId]);
  const students = useLiveQuery(
    async () =>
      sheet
        ? db.students.where('classGroupId').equals(sheet.classGroupId).sortBy('sortIndex')
        : [],
    [sheet?.classGroupId],
  );
  const records = useLiveQuery(
    () => db.attendance.where('sheetId').equals(sheetId).toArray(),
    [sheetId],
  );

  /**
   * ════════════════════════════════════════════════════════════════
   *  CLOSED IS NOT THE SAME THING AS READ-ONLY
   * ════════════════════════════════════════════════════════════════
   *
   * These used to be one boolean, and that WAS the bug: `canEdit` is false
   * for everybody once a sheet is chốt or khóa — the server computes it from
   * the sheet, not from the reader — so the screen went read-only for the
   * Ban học vụ too, while the banner cheerfully told them that only an admin
   * or manager could fix it. The one door out was the profile screen, one
   * child at a time, which is the wrong shape for "the catechist submitted
   * before the last four arrived".
   *
   *   locked        the ordinary path is shut: no marking into the offline
   *                 queue, no submitting, no bulk latecomer pass. True for
   *                 EVERYONE, admins included — privilege must not
   *                 short-circuit it, or a manager's queue would rewrite a
   *                 closed sheet with no trail (see isSheetEditable).
   *   overrideMode  ...but this reader may reach in through the other door,
   *                 which asks for a reason and writes the AuditLog entry.
   *   readOnly      nothing here can be changed at all — a catechist looking
   *                 at their own submitted sheet, or an OBSERVER.
   *
   * `canOverride` was already in the payload and already cached; until now
   * nothing read it.
   */
  const locked = sheet ? !sheet.canEdit : false;
  const overrideMode = locked && (sheet?.canOverride ?? false);
  const readOnly = locked && !overrideMode;

  useEffect(() => {
    // A closed sheet still reads best as the table where there is room — the
    // question is "what does this class say", and for the office it is also
    // "which row is wrong". Where there is not, it is the list.
    if (locked) setMode(wide ? { kind: 'table' } : { kind: 'review' });
  }, [locked, wide]);

  /**
   * A TABLET ROTATED TO PORTRAIT MUST NOT BE LEFT ON THE TABLE.
   *
   * Hiding the switcher's third button is not enough on its own: somebody
   * already IN the table view when the screen narrows would be stranded on
   * a six-column grid with no button left to leave it by. Falling back to
   * the list keeps the same information — the whole class, one row each —
   * in the shape that fits.
   */
  useEffect(() => {
    if (!wide) setMode((m) => (m.kind === 'table' ? { kind: 'review' } : m));
  }, [wide]);

  if (!sheet) {
    return (
      <main className="page">
        <BackButton
          onBack={onBack}
          label={t('common.back')}
        />
        <p style={{ marginTop: 16 }}>{t('att.notDownloaded')}</p>
      </main>
    );
  }

  const roster = students ?? [];
  const byStudent = new Map((records ?? []).map((r) => [r.studentId, r]));
  const pending = (records ?? []).filter((r) => r.synced === 0).length;

  // Counted by MEANING, not by "is it still the default". "Vắng có phép" is
  // an absence, and a strip that lumped it in with the children who turned up
  // would be read at a glance and believed.
  const total = roster.length;
  const attended = (records ?? []).filter((r) => isPresenceStatus(r.status)).length;
  const excused = (records ?? []).filter(
    (r) => r.status === AttendanceStatus.ABSENT_EXCUSED,
  ).length;
  const absent = total - attended - excused;

  async function mark(
    studentId: string,
    status: AttendanceStatus,
    extra?: { note?: string | null },
  ): Promise<AttendanceStatus | null> {
    setError(null);

    /**
     * ON A CLOSED SHEET THE TAP ASKS A QUESTION INSTEAD OF WRITING ONE.
     *
     * Not `recordAttendanceLocally`, deliberately: the offline queue is
     * pushed through /attendance/sync, which refuses a chốt or khóa sheet
     * whoever is asking. Queueing this would leave the correction stranded
     * on the phone behind an amber banner that never clears — so nothing is
     * written until the reason is typed and the server has taken it.
     */
    if (overrideMode) {
      const student = roster.find((s) => s.id === studentId);
      if (!student) return null;
      const record = byStudent.get(studentId);
      setMessage(null);
      setOverrideDraft({
        studentId,
        fullName: student.fullName,
        from: record?.status ?? AttendanceStatus.ABSENT,
        to: status,
        // From the RECORD, never from `extra`: the note box is frozen in this
        // mode, so what the server holds is what travels back to it.
        note: record?.note ?? null,
      });
      return null;
    }

    try {
      const stored = await recordAttendanceLocally(sheetId, studentId, status, extra);
      setMessage(null);
      return stored;
    } catch (e) {
      setError(describeWriteFailure(e, t));
      return null;
    }
  }

  /**
   * Mark SEVERAL children at once — latecomers usually arrive as a group.
   *
   * Written to IndexedDB one row at a time, like every other tap: there is no
   * bulk path on the server either, and inventing one would mean a second
   * implementation of the late/on-time rule for the case where it matters
   * most.
   */
  async function markMany(
    studentIds: string[],
    status: AttendanceStatus,
  ): Promise<boolean> {
    setError(null);
    try {
      for (const id of studentIds) {
        await recordAttendanceLocally(sheetId, id, status);
      }
    } catch (e) {
      setError(describeWriteFailure(e, t));
      return false;
    }

    setMessage(
      t('att.markedMany', {
        count: studentIds.length,
        status: t(`status.${status}`),
      }),
    );
    return true;
  }

  /**
   * Take back one child's unsent edit. Local only — there is nothing on the
   * server to undo, which is exactly why this is offered only while the row
   * is unsent.
   */
  async function discard(studentId: string, fullName: string) {
    setError(null);
    const restored = await discardLocalEdit(sheetId, studentId);
    setMessage(
      restored
        ? t('att.discarded', {
            name: fullName,
            status: t(`status.${restored}`),
          })
        : t('att.discardFailed', { name: fullName }),
    );
  }

  /**
   * Send just this child. The catechist is standing in front of them, and
   * "did that get through?" is a question about ONE record — pushing the
   * whole queue to answer it makes the reply about the class instead.
   */
  async function pushOne(studentId: string, fullName: string) {
    await runNetwork(t('att.op.push'), async () => {
      const r = await pushStudent(sheetId, studentId);
      return r.stale > 0
        ? t('att.pushedOneStale', { name: fullName })
        : t('att.pushedOne', { name: fullName });
    });
  }

  /**
   * Send the correction, and KEEP THE DIALOG OPEN IF IT FAILS.
   *
   * Not routed through `runNetwork` for that one reason: its catch leaves the
   * caller finished, and finishing here would close the dialog and throw away
   * a reason somebody typed out — the request that fails is the one on a bad
   * connection, which is also the one worth retrying without typing it again.
   *
   * The failure message is its own, too. "Dữ liệu vẫn nằm an toàn trên máy"
   * is true of every other network action on this screen and false of this
   * one: nothing was written anywhere, and saying otherwise would leave
   * someone believing a correction is queued when it is not.
   */
  async function saveOverride(draft: OverrideDraft, reason: string) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const result = await overrideStudent(
        sheetId,
        draft.studentId,
        draft.to,
        reason,
        draft.note,
      );
      setOverrideDraft(null);
      setMessage(
        t('att.override.done', {
          name: draft.fullName,
          status: statusLabel(t, result.status),
        }),
      );
    } catch (e) {
      setError(
        t('att.override.failed', {
          reason: e instanceof Error ? e.message : String(e),
        }),
      );
    } finally {
      setBusy(false);
    }
  }

  async function runNetwork(label: string, fn: () => Promise<string>) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      setMessage(await fn());
    } catch (e) {
      setError(
        t('att.netFailed', {
          label,
          reason: e instanceof Error ? e.message : String(e),
        }),
      );
    } finally {
      setBusy(false);
    }
  }

  /**
   * THE HOUSEKEEPING, FOLDED INTO THE SAME BUTTON AS EVERYWHERE ELSE.
   *
   * Re-fetching and uploading are things a catechist does once or twice a
   * morning; the marking is done thirty times. Giving them equal presence on
   * screen made a toolbar out of what should look like a class, so they live
   * behind the menu and the marking keeps the screen.
   *
   * Only these TWO are passed in now. "Danh sách lớp" and "Đăng xuất" used to
   * be listed here as well and are no longer this screen's business — every
   * screen's menu carries the same destinations underneath, and a duplicate
   * of one of them at the top would just be the same row twice.
   *
   * The unsent count stays OUTSIDE the menu, on the closed button: it is the
   * one thing here that has to be noticed without being looked for — data
   * that exists only on this phone is data nobody else can see yet.
   */
  const menuItems: ActionMenuItem[] = [
    {
      label: t('att.menu.push'),
      icon: <UploadIcon size={18} />,
      hint:
        pending > 0
          ? t('att.menu.pushPending', { count: pending })
          : t('att.menu.pushClean'),
      disabled: busy || pending === 0,
      onSelect: () =>
        void runNetwork(t('att.op.sync'), async () => {
          const r = await pushSheet(sheetId);
          return r.stale > 0
            ? t('att.pushedStale', { count: r.pushed, stale: r.stale })
            : t('att.pushed', { count: r.pushed });
        }),
    },
    {
      label: t('att.menu.reload'),
      icon: <RefreshIcon size={18} />,
      disabled: busy,
      onSelect: () =>
        void runNetwork(t('att.op.reload'), async () => {
          await downloadSheet(sheet!.classGroupId);
          return t('att.reloaded');
        }),
    },
  ];

  const header = (
    <>
      {/*
        Sign-out is handed an override rather than the menu's own.
        Signing out does NOT wipe what is on the phone — unsent marks survive
        it and are still there at the next login. It still asks when something
        is unsent, because the person tapping it has no way of knowing that,
        and "I logged out and my morning was gone" is a fear worth answering
        before it happens rather than after.

        Leaving for another screen is NOT guarded the same way. Nothing is
        lost by walking to the class list and back — the sheet is in
        IndexedDB, not in this component — so a confirmation there would be a
        question with no consequence behind it.
      */}
      <AppHeader
        title={sheet.className}
        subtitle={t('att.sessionOn', { date: formatDate(sheet.date) })}
        back={{ label: backLabel ?? t('att.menu.classes'), onClick: onBack }}
        menuItems={menuItems}
        menuBadge={pending > 0 ? String(pending) : null}
      />
      <StatusBanners
        sheet={sheet}
        pending={pending}
        overrideMode={overrideMode}
        t={t}
      />

      {confirmingLogout && (
        <section className="rise" style={{ ...ui.card, ...ui.confirmCard }}>
          <b>{t('att.logoutConfirm', { count: pending })}</b>
          <p style={{ marginBottom: 0, color: 'var(--warn-fg)' }}>
            {t('att.logoutBody')}
          </p>
          <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
            <button
              style={{ ...ui.button, marginTop: 0, width: 'auto' }}
              disabled={busy}
              onClick={() => {
                setConfirmingLogout(false);
                void runNetwork(t('att.op.sync'), async () => {
                  const r = await pushSheet(sheetId);
                  return t('att.pushed', { count: r.pushed });
                });
              }}
            >
              {t('att.logoutPushFirst')}
            </button>
            <button
              style={ui.dangerButton}
              onClick={() => {
                setConfirmingLogout(false);
                onLogout();
              }}
            >
              {t('att.logoutAnyway')}
            </button>
            <button
              style={ui.secondaryButton}
              onClick={() => setConfirmingLogout(false)}
            >
              {t('common.cancel')}
            </button>
          </div>
        </section>
      )}
      {/*
        AT THE TOP, WITH THE OTHER CONFIRMATIONS — not floating over the class.

        The status buttons stay live underneath it on purpose: tapping a
        different status while the reason is half-typed retargets this card
        rather than dismissing it, which is what somebody who has just
        realised they picked the wrong row actually wants. Keyed by child, so
        moving to a different student starts the reason again — a reason
        typed about Bình must never be filed against An.
      */}
      {overrideDraft && (
        <OverrideConfirm
          key={overrideDraft.studentId}
          draft={overrideDraft}
          busy={busy}
          onCancel={() => setOverrideDraft(null)}
          onSave={(reason) => void saveOverride(overrideDraft, reason)}
          t={t}
        />
      )}

      {/*
        THE TRAIL, FROM THE ROW IT IS ABOUT — for everyone, on every sheet.

        Not gated on canOverride and not gated on the sheet being closed: the
        catechist who cannot make an override is exactly the person who gets
        asked about one in the churchyard, and "the office changed it, go and
        ask them" is how a register stops being believed.
      */}
      {historyFor && (
        <AttendanceHistorySheet
          studentId={historyFor.studentId}
          studentName={historyFor.fullName}
          onClose={() => setHistoryFor(null)}
        />
      )}

      {message && (
        <div className="rise" style={{ ...ui.banner, ...ui.infoBanner }}>
          {message}
        </div>
      )}
      {error && (
        <div className="rise" style={ui.error}>
          {error}
        </div>
      )}

      {/*
        THE THREE VIEWS, ON THE SCREEN RATHER THAN IN THE MENU.
        "Xem lại cả lớp" used to be a menu item, which made the table's
        arrival a choice between burying a third view beside it or letting
        the menu grow into a list of places. Views are not actions: they are
        where you are, they are switched between constantly, and a control
        that shows which one is current is worth the row it costs.

        The latecomer search is NOT here. It is a task with an ending, not a
        place to be — it keeps its full-size button in the review, next to
        the other way into marking.
      */}
      <ViewSwitcher
        mode={mode}
        showTable={wide}
        t={t}
        onPick={(next) => {
          setMessage(null);
          // Leaving the list closes the panel with it: it is a thing you do
          // TO a row of this list, and coming back later to find it still
          // open over a different view would be a leftover, not a state.
          setMarkingFor(null);
          setMode(next);
        }}
      />
    </>
  );

  /**
   * ════════════════════════════════════════════════════════════════
   *  CONFIRMED IN THE PAGE, NEVER WITH window.confirm()
   * ════════════════════════════════════════════════════════════════
   *
   * This used to be a native confirm(). It has to be an in-page step for a
   * reason that is not cosmetic: a browser is allowed to suppress dialogs
   * and return false without showing anything — an embedded webview does it
   * by default, and every desktop browser does it once the user ticks
   * "prevent this page from creating more dialogs". The button then does
   * NOTHING, forever, with no error and nothing on screen to explain it. A
   * catechist would conclude the app is broken, and the class would auto-lock
   * on Saturday with the default all-absent data.
   *
   * It is also simply better here: the summary is three numbers the person
   * should read before committing, and a cramped iOS system dialog is the
   * worst place to put them.
   *
   * Held as a value rather than written inline, because the review and the
   * table are two views of the same sheet and both end in the same decision.
   * Duplicating it would be two confirmation flows to keep in step, and the
   * one that drifted would be the one that submits a class.
   */
  const submitControl = confirming ? (
    <section className="rise" style={{ ...ui.card, ...ui.confirmCard }}>
      <b>
        {t('att.submitConfirm', {
          className: sheet.className,
          date: formatDate(sheet.date),
        })}
      </b>
      <div style={{ marginTop: 8 }}>
        <b>{attended}</b> {t('att.sum.attended')} · <b>{excused}</b>{' '}
        {t('att.sum.excused')} · <b>{absent}</b> {t('att.sum.absent')}
      </div>
      <p style={{ marginBottom: 0, color: 'var(--warn-fg)' }}>
        {t('att.submitWarning')}
      </p>
      <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
        <button
          style={{ ...ui.button, marginTop: 0, width: 'auto' }}
          disabled={busy}
          onClick={() => {
            setConfirming(false);
            void runNetwork(t('att.op.submit'), async () => {
              await submitSheet(sheetId);
              return t('att.submitted');
            });
          }}
        >
          {busy ? t('att.submitting') : t('att.submitGo')}
        </button>
        <button
          style={ui.secondaryButton}
          disabled={busy}
          onClick={() => setConfirming(false)}
        >
          {t('common.cancel')}
        </button>
      </div>
    </section>
  ) : (
    <button style={ui.button} disabled={busy} onClick={() => setConfirming(true)}>
      {t('att.submit')}
    </button>
  );

  // ── CARD MODE: one child, filling the screen ──
  if (mode.kind === 'card' && roster.length > 0) {
    const index = Math.min(mode.index, roster.length - 1);
    const student = roster[index];
    const record = byStudent.get(student.id);
  
    const goTo = (next: number) => {
      setMessage(null);
      const count = roster.length;
      setMode({ kind: 'card', index: ((next % count) + count) % count });
    };

    return (
      <main className="page">
        {header}
        <StudentCard
          key={student.id}
          student={student}
          record={record}
          index={index}
          total={roster.length}
          /**
           * NO AUTO-ADVANCE. The card moves only when someone presses the
           * arrows.
           *
           * Marking used to jump to the next child on "Có mặt" and "Vắng
           * không phép" — one tap per child, which is faster right up until
           * it is wrong. A mis-tap took the child off screen before the
           * catechist could see what had been recorded, and correcting it
           * meant working out who had just gone past. Advancing is now
           * something a person does, which also means a status can be tapped
           * twice, changed, or annotated without the screen moving underneath
           * them.
           */
          onMark={(status, extra) => void mark(student.id, status, extra)}
          busy={busy}
          onPush={() => void pushOne(student.id, student.fullName)}
          onDiscard={() => void discard(student.id, student.fullName)}
          onPrev={index > 0 ? () => goTo(index - 1) : null}
          onNext={() => goTo(index + 1)}
          onSwipePrev={() => goTo(index - 1)}
          onSwipeNext={() => goTo(index + 1)}
          onHistory={() =>
            setHistoryFor({ studentId: student.id, fullName: student.fullName })
          }
          readOnly={readOnly}
          overrideMode={overrideMode}
          t={t}
        />
      </main>
    );
  }

  // ── TABLE MODE: the whole class on one grid, editable in place ──
  if (mode.kind === 'table') {
    return (
      /*
        The ONE screen that earns the wide column. Everything else in this
        app is a measure of text or a stack of buttons, and stretching those
        to 1180px makes them harder to read; a table of thirty children with
        four statuses each is the opposite — it is cramped at 460 and
        comfortable at 1180.
      */
      <main className="page page--wide">
        {header}
        <AttendanceTable
          roster={roster}
          byStudent={byStudent}
          readOnly={readOnly}
          overrideMode={overrideMode}
          busy={busy}
          onMark={(studentId, status, extra) =>
            void mark(studentId, status, extra)
          }
          onPush={(studentId, fullName) => void pushOne(studentId, fullName)}
          onDiscard={(studentId, fullName) => void discard(studentId, fullName)}
          onHistory={(studentId, fullName) =>
            setHistoryFor({ studentId, fullName })
          }
        />
        {/* `locked`, not `readOnly`: a sheet already chốt cannot be chốt again
            by anyone, and an admin who may correct a row may not re-submit. */}
        {!locked && submitControl}
      </main>
    );
  }

  // ── SEARCH MODE: find the latecomers by name and mark them ──
  if (mode.kind === 'search') {
    return (
      <main className="page">
        {header}
        <LatecomerSearch
          roster={roster}
          byStudent={byStudent}
          /* Marking a group at once has no override door behind it: the
             server takes corrections one child at a time, each with its own
             reason, and a bulk button here would be four audit entries
             sharing one sentence. Unreachable while locked anyway — the way
             in is hidden below — this keeps it true if that ever changes. */
          readOnly={locked}
          onApply={markMany}
          t={t}
        />
      </main>
    );
  }

  // ── REVIEW MODE: the whole class, to check before submitting ──
  return (
    <main className="page">
      {header}

      {/*
        Two buttons, equal width, one row. They are the two ways INTO marking
        — the whole class from the top, or one latecomer by name — and giving
        them the same weight says they are alternatives rather than a primary
        and an afterthought. The network actions live up in the header.
      */}
      {!locked && (
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button
            style={{ ...ui.secondaryButton, flex: 1 }}
            onClick={() => {
              setMarkingFor(null);
              setMode({ kind: 'card', index: 0 });
            }}
          >
            {t('att.markWholeClass')}
          </button>
          <button
            style={{ ...ui.secondaryButton, flex: 1 }}
            onClick={() => {
              setMessage(null);
              setMarkingFor(null);
              setMode({ kind: 'search' });
            }}
          >
            {t('att.markLatecomer')}
          </button>
        </div>
      )}

      <div style={{ ...ui.banner, ...ui.neutralBanner }}>
        <b>{attended}</b> {t('att.sum.attended')} · <b>{excused}</b>{' '}
        {t('att.sum.excused')} · <b>{absent}</b> {t('att.sum.absent')}
      </div>

      {/*
        The tap target is a whole row of text with no chevron on it, so the
        one sentence that says what it does is worth its line. Hidden on a
        closed sheet, where the rows do nothing.
      */}
      {!readOnly && (
        <div style={{ ...ui.subtle, marginTop: 10 }}>{t('att.list.hint')}</div>
      )}

      <section style={{ ...ui.card, padding: 0, overflow: 'hidden' }}>
        {roster.map((student, index) => {
          const record = byStudent.get(student.id);
          const status = record?.status ?? AttendanceStatus.ABSENT;
          // From the DATABASE, so looked up through the total helper — see
          // statusColor(). This exact line, with a bare index, is what a
          // row cached before the LATE_* merge blanked the screen on.
          const colour = statusColor(status);
          const unsynced = record?.synced === 0;

          /*
            THE WHOLE ROW GOES AMBER when the edit is still on this phone.
            A mark on one corner is something to spot; a tinted row is
            something you cannot read past — and this list is read by
            scrolling, at arm's length, looking for exactly this.

            The row is a <div>, not a <button>, precisely because it now
            holds buttons of its own: a control inside a control is invalid
            markup and, worse, gives one tap two meanings.
          */
          return (
            <div
              key={student.id}
              style={{
                ...ui.row,
                cursor: 'default',
                ...(unsynced ? { background: ui.unsyncedSurface.background } : null),
              }}
            >
              {/*
                NOT ui.row again: that style is width:100%, and a full-width
                child inside a flex row shoves the status tag off the edge.
                The name area takes what is left after the controls.
              */}
              <button
                style={{
                  flex: 1,
                  minWidth: 0,
                  padding: 0,
                  background: 'transparent',
                  // Longhand, not the `border` shorthand: React leaves a
                  // shorthand's siblings alone when an earlier render set one
                  // of them, and the button then keeps the browser's default
                  // outset bottom border — a stray underline under every name.
                  borderTop: 0,
                  borderRight: 0,
                  borderBottom: 0,
                  borderLeft: 0,
                  font: 'inherit',
                  color: 'inherit',
                  textAlign: 'left',
                  cursor: readOnly ? 'default' : 'pointer',
                }}
                disabled={readOnly}
                /*
                  The panel, not the card walk — see `markingFor`. The whole
                  name area is the target rather than a separate chevron:
                  "tap the child you want to change" is the sentence the row
                  should read as, and a 44px-tall name is a far easier thing
                  to hit in a churchyard than an icon beside it.
                */
                aria-label={t('att.quick.open', { name: student.fullName })}
                onClick={() => {
                  setMessage(null);
                  setMarkingFor(student.id);
                }}
              >
                {/*
                  Saint name ABOVE, the way the name is actually said —
                  "Maria Trần Thị Bình" — and the day's note below, where a
                  note belongs. It used to share a line with the saint name,
                  which read as though "Giuse" and "về sớm vì sốt" were the
                  same kind of fact about the child.
                */}
                <span style={{ flex: 1, minWidth: 0 }}>
                  <div style={ui.subtle}>{student.saintName}</div>
                  <b>{student.fullName}</b>
                  {record?.note && <div style={ui.subtle}>{record.note}</div>}
                </span>
              </button>

              {/*
                `locked`, not `readOnly`: these two act on the offline queue,
                and /attendance/sync refuses a closed sheet whoever is asking.
                An admin holding a stale unsent row would otherwise be offered
                a button whose only possible outcome is a 409.
              */}
              {unsynced && !locked && (
                /* A pair, not two separate controls: 2px between them, the
                   row's own 10px gap to everything else. */
                <div style={{ display: 'flex', gap: 2, flexShrink: 0 }}>
                  <button
                    style={{ ...ui.rowIconButton, color: 'var(--accent)' }}
                    disabled={busy}
                    title={t('att.pushRow', { name: student.fullName })}
                    aria-label={t('att.pushRow', { name: student.fullName })}
                    onClick={() => void pushOne(student.id, student.fullName)}
                  >
                    <UploadIcon size={18} />
                  </button>
                  <button
                    style={{ ...ui.rowIconButton, color: 'var(--danger)' }}
                    disabled={busy}
                    title={t('att.discardRow', { name: student.fullName })}
                    aria-label={t('att.discardRow', { name: student.fullName })}
                    onClick={() => void discard(student.id, student.fullName)}
                  >
                    <CloseIcon />
                  </button>
                </div>
              )}

              <button
                style={{ ...ui.rowIconButton, color: 'var(--fg-muted)' }}
                title={t('audit.buttonFor', { name: student.fullName })}
                aria-label={t('audit.buttonFor', { name: student.fullName })}
                onClick={() =>
                  setHistoryFor({
                    studentId: student.id,
                    fullName: student.fullName,
                  })
                }
              >
                <HistoryIcon />
              </button>

              <span
                style={{
                  ...ui.statusTag,
                  background: colour.bg,
                  color: colour.fg,
                  borderColor: colour.border,
                }}
              >
                {statusLabel(t, status)}
              </span>
            </div>
          );
        })}
      </section>

      {!locked && submitControl}

      {/*
        THE STATUS PANEL FOR ONE ROW, over the list it was opened from.

        Looked up from the roster on every render rather than stored: a child
        removed by a reload while the panel is open closes it, instead of
        leaving a panel that writes to an id no longer in the class.

        Keyed by child, like the override card is, so the note draft inside
        belongs to the name in the title and never survives into another.
      */}
      {markingFor &&
        (() => {
          const index = roster.findIndex((s) => s.id === markingFor);
          if (index < 0) return null;
          const student = roster[index];
          return (
            <QuickMarkSheet
              key={student.id}
              student={student}
              record={byStudent.get(student.id)}
              busy={busy}
              readOnly={readOnly}
              overrideMode={overrideMode}
              onMark={(status, extra) => mark(student.id, status, extra)}
              onPush={() => void pushOne(student.id, student.fullName)}
              onDiscard={() => void discard(student.id, student.fullName)}
              onOpenCard={() => {
                setMarkingFor(null);
                setMode({ kind: 'card', index });
              }}
              onClose={() => setMarkingFor(null)}
              t={t}
            />
          );
        })()}
    </main>
  );
}

/**
 * ════════════════════════════════════════════════════════════════
 *  THE LATECOMER SEARCH
 * ════════════════════════════════════════════════════════════════
 *
 * NO NETWORK, like everything else on this screen. It filters the roster
 * already sitting in IndexedDB, so it works in the churchyard with no signal
 * and answers as fast as the catechist can type.
 *
 * The default list — with nothing typed — is the children still marked absent.
 * That IS the set a latecomer comes from, so the common case needs no typing
 * at all: a class of thirty that has been through the card walk leaves three
 * or four names here, and the child who just walked in is one of them.
 *
 * Selection is multiple because latecomers arrive in groups (a family, or the
 * ones who went to the earlier Mass). Marking them one at a time is the thing
 * this screen exists to avoid.
 */
/**
 * ════════════════════════════════════════════════════════════════
 *  WHICH VIEW AM I IN — AND WHAT ELSE IS THERE?
 * ════════════════════════════════════════════════════════════════
 *
 * VIEWS OF ONE SHEET, never different sheets:
 *
 *   Từng em   one card at a time, for a thumb in a churchyard
 *   Danh sách the class as rows, for reading through before submitting
 *   Bảng      the class as a grid, every status one click away —
 *             ONLY on a laptop or a tablet in landscape (see `showTable`)
 *
 * So this is two buttons on a phone and three on a desk. The first two are
 * always both there: they are the two ways of reading the same class and
 * neither depends on how much screen there is.
 *
 * Shown as a segmented control rather than hidden in the ⋮ menu, because a
 * view is not an action. Actions are done once and forgotten; a view is
 * WHERE YOU ARE, it is switched between repeatedly, and the control has to
 * answer "which one am I looking at" without being opened. The menu keeps
 * what it is good at — the four things done twice a morning.
 *
 * The latecomer search is deliberately absent. It is a task with an ending,
 * not a place to be, and it keeps its full-size button in the list view
 * beside the other way into marking.
 *
 * Entering the card view lands on the FIRST child rather than resuming
 * wherever the walk was: coming back to the cards is either the start of a
 * pass or a hunt for one name, and the second is what the search is for.
 */
function ViewSwitcher({
  mode,
  showTable,
  onPick,
  t,
}: {
  mode: Mode;
  /**
   * False on a phone and on a tablet held portrait. The button is not
   * disabled, it is ABSENT: a greyed-out control invites the reader to work
   * out what would enable it, and the answer — "hold a bigger device" — is
   * not something they can act on.
   */
  showTable: boolean;
  onPick: (mode: Mode) => void;
  t: Translate;
}) {
  const options: { key: Mode['kind']; label: string; target: Mode }[] = [
    {
      key: 'card',
      label: t('att.view.card'),
      target: { kind: 'card', index: 0 },
    },
    ...(showTable
      ? [
          {
            key: 'table' as const,
            label: t('att.view.table'),
            target: { kind: 'table' } as Mode,
          },
        ]
      : [
        {
          key: 'review' as const,
          label: t('att.view.list'),
          target: { kind: 'review' } as Mode,
        }
      ]),
  ];

  return (
    <div
      role="group"
      aria-label={t('att.view.label')}
      style={{
        display: 'flex',
        gap: 4,
        marginTop: 12,
        padding: 4,
        background: 'var(--bg-sunken)',
        border: '1px solid var(--border)',
        borderRadius: 10,
      }}
    >
      {options.map((option) => {
        /*
          The latecomer search is not one of the three, and while it is open
          NONE of them is current. Marking one anyway would tell the reader
          they are somewhere they are not.
        */
        const active = mode.kind === option.key;
        return (
          <button
            key={option.key}
            type="button"
            aria-pressed={active}
            style={{
              flex: 1,
              minHeight: 40,
              padding: '6px 10px',
              fontSize: 14.5,
              fontWeight: 700,
              borderRadius: 7,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              background: active ? 'var(--primary)' : 'transparent',
              color: active ? 'var(--primary-fg)' : 'var(--fg-soft)',
              border: active ? '1px solid var(--primary)' : '1px solid transparent',
            }}
            onClick={() => onPick(option.target)}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

function LatecomerSearch({
  roster,
  byStudent,
  readOnly,
  onApply,
  t,
}: {
  roster: CachedStudent[];
  byStudent: Map<string, LocalAttendance>;
  readOnly: boolean;
  onApply: (studentIds: string[], status: AttendanceStatus) => Promise<boolean>;
  t: Translate;
}) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const trimmed = query.trim();
  const results = trimmed
    ? roster.filter((s) =>
        matchesName(trimmed, {
          fullName: s.fullName,
          saintName: s.saintName,
          publicCode: s.publicCode,
        }),
      )
    : roster.filter(
        (s) =>
          (byStudent.get(s.id)?.status ?? AttendanceStatus.ABSENT) ===
            AttendanceStatus.ABSENT ||
          /**
           * A child STAYS on the list while they are still selected, even
           * once they are no longer absent.
           *
           * Without this they vanish the instant they are marked — and the
           * message telling the catechist to press the same button again to
           * overrule the clock becomes impossible to act on, because the
           * names it refers to are gone from the screen. They drop off when
           * the selection clears, which is the moment they are actually done.
           */
          selected.includes(s.id),
      );

  const toggle = (id: string) => {
    setSelected((current) =>
      current.includes(id)
        ? current.filter((x) => x !== id)
        : [...current, id],
    );
  };

  async function apply(status: AttendanceStatus) {
    setBusy(true);
    const ok = await onApply(selected, status);
    setBusy(false);
    if (ok) setSelected([]);
  }

  return (
    <>
      <h2 style={{ fontSize: 18, marginTop: 16, marginBottom: 2 }}>
        {t('att.late.title')}
      </h2>
      <div style={ui.subtle}>{t('att.late.hint')}</div>

      <input
        style={{ ...ui.input, marginTop: 12 }}
        value={query}
        placeholder={t('att.late.placeholder')}
        enterKeyHint="search"
        autoCapitalize="none"
        autoCorrect="off"
        onChange={(e) => setQuery(e.target.value)}
      />
      <div style={{ ...ui.subtle, marginTop: 6 }}>
        {trimmed
          ? t('att.late.matches', { count: results.length, query: trimmed })
          : t('att.late.absentLeft', { count: results.length })}
      </div>

      <section style={{ ...ui.card, padding: 0, overflow: 'hidden' }}>
        {results.length === 0 && (
          <p style={{ ...ui.subtle, padding: 16, margin: 0 }}>
            {trimmed ? t('att.late.noMatch') : t('att.late.allDone')}
          </p>
        )}
        {results.map((student) => {
          const status =
            byStudent.get(student.id)?.status ?? AttendanceStatus.ABSENT;
          const colour = statusColor(status);
          const isSelected = selected.includes(student.id);
          return (
            <button
              key={student.id}
              style={{
                ...ui.row,
                // Selection wins over the unsent tint: it is the thing the
                // catechist is doing right now.
                background: isSelected
                  ? 'var(--accent-bg)'
                  : byStudent.get(student.id)?.synced === 0
                    ? ui.unsyncedSurface.background
                    : 'transparent',
              }}
              disabled={readOnly}
              aria-pressed={isSelected}
              onClick={() => toggle(student.id)}
            >
              {/*
                A drawn box, not a checkbox input: the whole 52px row is the
                tap target, and a real checkbox inside a button would give the
                row two competing ones.
              */}
              <span
                aria-hidden
                style={{
                  flexShrink: 0,
                  width: 22,
                  height: 22,
                  borderRadius: 6,
                  border: `2px solid ${
                    isSelected ? 'var(--primary)' : 'var(--border-strong)'
                  }`,
                  background: isSelected ? 'var(--primary)' : 'var(--bg-raised)',
                  color: 'var(--primary-fg)',
                  fontSize: 14,
                  lineHeight: '19px',
                  textAlign: 'center',
                }}
              >
                {isSelected ? '✓' : ''}
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <div style={ui.subtle}>{student.saintName}</div>
                <b>{student.fullName}</b>
              </span>
              <span
                style={{
                  ...ui.statusTag,
                  background: colour.bg,
                  color: colour.fg,
                  borderColor: colour.border,
                }}
              >
                {statusLabel(t, status)}
              </span>
            </button>
          );
        })}
      </section>

      {selected.length > 0 && !readOnly && (
        <section
          className="rise"
          style={{
            ...ui.card,
            borderColor: 'var(--accent-border)',
            background: 'var(--bg-sunken)',
          }}
        >
          <b>{t('att.late.applyTo', { count: selected.length })}</b>
          {/*
            Four full-width buttons on a phone, four across on a desktop.
            The stack is right under a thumb and wrong under a mouse, and
            this is the one screen where both happen.
          */}
          <div className="status-grid" style={{ marginTop: 10 }}>
            {ATTENDANCE_STATUS_ORDER.map((status) => {
              const colour = STATUS_COLOR[status];
              return (
                <button
                  key={status}
                  disabled={busy}
                  style={{
                    minHeight: 52,
                    padding: '12px 16px',
                    fontSize: 16,
                    fontWeight: 700,
                    borderRadius: 10,
                    cursor: 'pointer',
                    background: 'var(--bg-raised)',
                    color: 'var(--fg)',
                    border: `2px solid ${colour.border}`,
                  }}
                  onClick={() => void apply(status)}
                >
                  {t(`status.${status}`)}
                </button>
              );
            })}
          </div>
          <button
            style={{ ...ui.secondaryButton, marginTop: 12 }}
            disabled={busy}
            onClick={() => setSelected([])}
          >
            {t('att.late.clear')}
          </button>
        </section>
      )}
    </>
  );
}

/**
 * ════════════════════════════════════════════════════════════════
 *  THE FOUR STATUS BUTTONS, OVER THE ROW THEY BELONG TO
 * ════════════════════════════════════════════════════════════════
 *
 * The list is read by scrolling: "who is still marked vắng", "did I get
 * Bình?". The answer is almost always about two or three rows, and the tap
 * that fixes one of them must not cost the reader their place in the class.
 * So this comes UP OVER the list — the row is still underneath it, and the
 * next row is where it was when the panel goes down.
 *
 * IT WRITES THROUGH THE SAME `onMark` AS EVERY OTHER VIEW, exactly as the
 * table does: same IndexedDB path, same unsynced bookkeeping, same override
 * door on a closed sheet. There is no second way to record attendance here.
 *
 * ── WHEN IT CLOSES ITSELF ─────────────────────────────────────────
 *
 * "Có mặt" and "Vắng không phép" are the whole decision, so the panel goes
 * back down and the reader is looking at the list again with the row updated
 * — one tap to open, one to mark, nothing to dismiss. "Đi trễ" and "Vắng có
 * phép" are NOT the whole decision: they raise the note box, which is the
 * next thing the same person wants, so the panel stays up.
 *
 * This is not the auto-advance the card walk deliberately does not do. That
 * one took the child OFF SCREEN before the catechist could see what had been
 * recorded; this puts them back on it, in the row that now reads "Có mặt",
 * with the panel one tap away again if it was the wrong name.
 */
function QuickMarkSheet({
  student,
  record,
  busy,
  readOnly,
  overrideMode,
  onMark,
  onPush,
  onDiscard,
  onOpenCard,
  onClose,
  t,
}: {
  student: CachedStudent;
  record: LocalAttendance | undefined;
  busy: boolean;
  readOnly: boolean;
  /**
   * Closed sheet, admin or manager. The buttons stay live — a press hands
   * back `null` because nothing was written: the reason card is waiting at
   * the TOP OF THE PAGE, underneath this panel, so the panel has to get out
   * of the way rather than sit over the question it just asked.
   */
  overrideMode: boolean;
  /** The screen's own `mark`, giving back what was stored — or null. */
  onMark: (
    status: AttendanceStatus,
    extra: { note?: string | null },
  ) => Promise<AttendanceStatus | null>;
  onPush: () => void;
  onDiscard: () => void;
  /** Into the card walk AT THIS CHILD, for whoever wants the big card. */
  onOpenCard: () => void;
  onClose: () => void;
  t: Translate;
}) {
  /**
   * The stored note arrives LATE and the draft has to follow it — the roster
   * and the records are two separate live queries. Same pattern, and same
   * reason, as StudentCard and the table row: seeding once at mount shows an
   * empty box for a child who already has a note, and then writes that blank
   * over the real one on the next status tap.
   */
  const stored = record?.note ?? '';
  const [note, setNote] = useState(stored);
  const [seen, setSeen] = useState(stored);
  if (stored !== seen) {
    setSeen(stored);
    setNote(stored);
  }

  const status = record?.status ?? null;
  /**
   * The chip says what the row says, so a child with no record yet reads
   * "Vắng không phép" here too — everyone starts absent, and a blank chip
   * would be the one place on the screen that pretends otherwise.
   */
  const shown = status ?? AttendanceStatus.ABSENT;
  const chip = statusColor(shown);
  const needsDetail = (s: AttendanceStatus | null) =>
    s !== null && s !== AttendanceStatus.PRESENT && s !== AttendanceStatus.ABSENT;

  async function apply(next: AttendanceStatus) {
    const saved = await onMark(next, { note });
    // null means the override door opened instead of a write — see above.
    if (saved === null || !needsDetail(saved)) onClose();
  }

  return (
    <BottomSheet
      title={student.fullName}
      subtitle={
        <span
          style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}
        >
          {student.saintName && <span>{student.saintName}</span>}
          <span
            style={{
              ...ui.statusTag,
              background: chip.bg,
              color: chip.fg,
              /*
                The whole shorthand, not `borderColor` over ui.statusTag's
                `1px solid transparent`. This chip changes colour WHILE it is
                on screen — every status tap repaints it — and React warns,
                rightly, that overriding one half of a shorthand on a
                rerender leaves the other half wherever it happened to be.
              */
              border: `1px solid ${chip.border}`,
            }}
          >
            {statusLabel(t, shown)}
          </span>
          {record?.synced === 0 && <UnsyncedMark t={t} />}
        </span>
      }
      onClose={onClose}
      /*
        The way out of the panel and the way INTO the card, side by side at
        the bottom. The card is offered, not imposed: the tap that opened
        this used to go straight there, and for the reader correcting three
        rows that was three round trips out of the list and back.
      */
      footer={
        <>
          <button style={{ ...ui.secondaryButton, flex: 1 }} onClick={onOpenCard}>
            {t('att.quick.openCard')}
          </button>
        </>
      }
    >
      {/* The same grid as the card: stacked under a thumb, four across
          under a mouse. Full-size buttons, because this is the control the
          panel exists for — not a menu of small ones. */}
      <div className="status-grid">
        {ATTENDANCE_STATUS_ORDER.map((s) => {
          const colour = STATUS_COLOR[s];
          const active = s === status;
          return (
            <button
              key={s}
              type="button"
              disabled={readOnly}
              aria-pressed={active}
              aria-label={t('att.table.setStatus', {
                name: student.fullName,
                status: t(`status.${s}`),
              })}
              style={{
                minHeight: 52,
                padding: '12px 16px',
                fontSize: 17,
                fontWeight: 700,
                borderRadius: 10,
                cursor: readOnly ? 'default' : 'pointer',
                background: active ? colour.bg : 'var(--bg-raised)',
                color: active ? colour.fg : 'var(--fg)',
                border: `2px solid ${active ? colour.border : 'var(--border)'}`,
                opacity: readOnly && !active ? 0.45 : 1,
              }}
              onClick={() => void apply(s)}
            >
              {t(`status.${s}`)}
            </button>
          );
        })}
      </div>

      {needsDetail(status) && (
        <>
          <label style={ui.label} htmlFor="quick-note">
            {t('att.card.noteLabel')}{' '}
            <span style={ui.subtle}>{t('att.card.noteOptional')}</span>
          </label>
          <input
            id="quick-note"
            style={ui.input}
            value={note}
            /* Frozen while correcting a closed sheet, like everywhere else:
               the note is what happened in the room that morning, and an
               override carries it through untouched. */
            disabled={readOnly || overrideMode}
            placeholder={t('att.card.notePlaceholder')}
            onChange={(e) => setNote(e.target.value)}
            /* On blur, not per keystroke — a note typed letter by letter
               would be thirty records and thirty clientUpdatedAt values for
               the merge to reason about. Closing the panel blurs it first,
               so nothing typed is lost. */
            onBlur={() => {
              if (status && note !== stored) void onMark(status, { note });
            }}
          />
        </>
      )}

      {/*
        `busy`-guarded, and only while the row is unsent and the sheet open —
        the same rule as the list row and the card. /attendance/sync refuses
        a closed sheet whoever is asking, so on one of those these two would
        be buttons whose only outcome is a 409.
      */}
      {record?.synced === 0 && !readOnly && !overrideMode && (
        <div style={{ marginTop: 14 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--warn)' }}>
            {t('att.unsyncedTitle')}
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            {/* Send first, discard second: the position under the thumb
                should not be the one that destroys work. */}
            <button
              style={{
                ...ui.secondaryButton,
                minHeight: 36,
                padding: '6px 12px',
                fontSize: 14,
              }}
              disabled={busy}
              onClick={onPush}
            >
              {busy ? t('att.card.pushing') : t('att.card.push')}
            </button>
            <button style={ui.dangerButton} disabled={busy} onClick={onDiscard}>
              {t('att.card.discard')}
            </button>
          </div>
        </div>
      )}
    </BottomSheet>
  );
}

/**
 * One child, filling the screen.
 *
 * There is NO reason box. Marking a child late is the catechist's judgement
 * and needs no justification typed beside it; if the lateness was outside the
 * child's control they tap Có mặt (twice, if the clock argues) and the matter
 * ends there. See AttendanceStatus.
 */
function StudentCard({
  student,
  record,
  index,
  total,
  onMark,
  onPush,
  onDiscard,
  busy,
  onPrev,
  onNext,
  onSwipePrev,
  onSwipeNext,
  onHistory,
  readOnly,
  overrideMode,
  t,
}: {
  student: CachedStudent;
  record: LocalAttendance | undefined;
  index: number;
  total: number;
  onMark: (
    status: AttendanceStatus,
    extra: { note?: string | null },
  ) => void | Promise<void>;
  onPush: () => void;
  onDiscard: () => void;
  busy: boolean;
  onPrev: (() => void) | null;
  onNext: () => void;
  /**
   * The swipe's own two, separate from the arrows on purpose — they WRAP
   * rather than ending the walk. See `wrapTo` at the call site.
   */
  onSwipePrev: () => void;
  onSwipeNext: () => void;
  /** Open this child's edit history. Offered on every sheet, to every role. */
  onHistory: () => void;
  /**
   * A SUBMITTED OR LOCKED SHEET IS READ-ONLY HERE TOO.
   *
   * The card is normally unreachable on a submitted sheet — opening one
   * lands on the list or the table — but the view switcher can walk back
   * into it, and reading a submitted class one child at a time is a
   * perfectly reasonable thing to want. What is NOT reasonable is that the
   * four big status buttons stayed live: a tap wrote an edit into IndexedDB
   * that the server is guaranteed to refuse ("bảng điểm danh đã được
   * chốt"), leaving the phone holding a change that can never leave it and
   * an amber banner that never clears.
   */
  readOnly: boolean;
  /**
   * The sheet is closed, but this reader may reach in through the override
   * door. The four status buttons stay LIVE — a press opens the reason card
   * at the top of the screen instead of writing to IndexedDB — while the
   * things that belong to the offline queue (the note box, "gửi", "hủy") do
   * not, because that queue is shut on a closed sheet for everyone.
   */
  overrideMode: boolean;
  t: Translate;
}) {
  /**
   * The stored note arrives LATE and the draft has to follow it: the roster
   * and the attendance records are two separate live queries, so this card
   * can mount before the record exists. Seeding once at mount showed an
   * empty box for a child who already had a note — and then wrote that
   * blank over the real one on the next status tap. See AttendanceTable,
   * which had to solve the same thing.
   */
  const stored = record?.note ?? '';
  const [note, setNote] = useState(stored);
  const [seen, setSeen] = useState(stored);
  if (stored !== seen) {
    setSeen(stored);
    setNote(stored);
  }

  const status = record?.status ?? null;
  /**
   * The note is for what happened that day, and it is only offered once a
   * status that tends to need one is chosen — a box on every card would push
   * the buttons below the fold on a small phone, and the buttons are the
   * whole point. The teacher's assessment of the child is NOT here: it is one
   * per academic year, on the profile page.
   */
  const needsDetail =
    status !== null && status !== AttendanceStatus.PRESENT && status !== AttendanceStatus.ABSENT;

  /** Flick left for the next child, right for the previous one; both wrap. */
  const swipe = useHorizontalSwipe({
    onSwipeLeft: onSwipeNext,
    onSwipeRight: onSwipePrev,
  });

  return (
    <div
      {...swipe.handlers}
      className="swipe-surface"
      /*
        The SNAP-BACK is a class, not an inline transition: an inline style
        cannot be reached by the reduced-motion media query, and a card that
        slides regardless of the system setting is exactly what that setting
        exists to prevent. Only the offset — a computed pixel value — stays
        inline, and while dragging the attribute below turns the transition
        off so the card tracks the finger frame for frame.
      */
      data-dragging={swipe.dragging ? '' : undefined}
      style={{
        transform: swipe.offset ? `translateX(${swipe.offset}px)` : undefined,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          marginTop: 16,
          ...ui.subtle,
        }}
      >
        <span>{t('att.card.position', { index: index + 1, total })}</span>
        <span
          aria-hidden
          style={{
            flex: 1,
            height: 6,
            borderRadius: 999,
            background: 'var(--border)',
            overflow: 'hidden',
          }}
        >
          <span
            style={{
              display: 'block',
              height: '100%',
              width: `${((index + 1) / total) * 100}%`,
              background: 'var(--primary)',
            }}
          />
        </span>
      </div>

      <section
        style={{
          ...ui.card,
          textAlign: 'center',
          padding: '24px 16px',
          position: 'relative',
          ...(record?.synced === 0
            ? {
                borderColor: 'var(--warn-border)',
                background: 'var(--unsynced-card-bg)',
              }
            : null),
        }}
      >
        {/*
          Hung off the top-left edge, half outside the card, the way a ribbon
          marker sticks out of a book. Visible before the eye reaches the name
          and impossible to mistake for something to press.
        */}
        {record?.synced === 0 && (
          <span style={{ position: 'absolute', top: -4, left: 14 }}>
            <UnsyncedMark size={22} t={t} />
          </span>
        )}
        {/* The same circle the rosters lead their rows with, four sizes up.
            See lib/Avatar.tsx for why it is a letter and not a colour. */}
        <div style={{ margin: '0 auto 12px' }}>
          <Avatar name={student.fullName} size={72} />
        </div>
        <div style={{ ...ui.subtle, marginBottom: 2 }}>{student.saintName}</div>
        <div style={{ fontSize: 26, fontWeight: 700, lineHeight: 1.25 }}>
          {student.fullName}
        </div>
        {status && (
          <div
            style={{
              display: 'inline-block',
              marginTop: 12,
              padding: '4px 12px',
              borderRadius: 999,
              fontSize: 13,
              fontWeight: 700,
              background: statusColor(status).bg,
              color: statusColor(status).fg,
            }}
          >
            {statusLabel(t, status)}
          </div>
        )}

        {/*
          Quiet, under the status and above the buttons: this is a question
          asked occasionally ("who moved this child to vắng?"), not part of
          marking a class, and it must not compete with the four controls
          this card exists for.
        */}
        <div>
          <button
            style={{
              ...ui.linkButton,
              marginTop: 10,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              textDecoration: 'none',
            }}
            onClick={onHistory}
          >
            <HistoryIcon size={16} />
            {t('audit.button')}
          </button>
        </div>

        {/*
          The state in words under the name, and the undo beside it. Offered
          ONLY while the row is unsent: once the server has it, putting a
          child back is a new decision that travels like any other, and a
          button here that silently rewrote a synced record would be an edit
          with no trail.

          And only while the sheet is OPEN, matching the list and the table.
          "Gửi thay đổi" against a submitted sheet is a request the server
          refuses by design, so offering it is offering a button whose only
          outcome is an error message.
        */}
        {record?.synced === 0 && !readOnly && !overrideMode && (
          <div className="rise" style={{ marginTop: 10 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--warn)' }}>
              {t('att.unsyncedTitle')}
            </div>
            <div
              style={{
                display: 'flex',
                gap: 8,
                justifyContent: 'center',
                marginTop: 8,
              }}
            >
              {/*
                Send first, discard second. Sending is the ordinary ending and
                discarding is the one that destroys work — the position under
                the thumb should not be the destructive one.
              */}
              <button
                style={{
                  ...ui.secondaryButton,
                  minHeight: 36,
                  padding: '6px 12px',
                  fontSize: 14,
                }}
                disabled={busy}
                onClick={onPush}
              >
                {busy ? t('att.card.pushing') : t('att.card.push')}
              </button>
              <button style={ui.dangerButton} disabled={busy} onClick={onDiscard}>
                {t('att.card.discard')}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Stacked under a thumb, four across under a mouse. */}
      <div className="status-grid" style={{ marginTop: 12 }}>
        {ATTENDANCE_STATUS_ORDER.map((s) => {
          const colour = STATUS_COLOR[s];
          const active = s === status;
          return (
            <button
              key={s}
              disabled={readOnly}
              style={{
                minHeight: 56,
                padding: '12px 16px',
                fontSize: 17,
                fontWeight: 700,
                borderRadius: 10,
                cursor: readOnly ? 'default' : 'pointer',
                background: active ? colour.bg : 'var(--bg-raised)',
                /*
                  The CHOSEN status keeps its colour even when locked — it is
                  the fact the card exists to show, and greying it out would
                  hide the answer along with the controls. The other three
                  fade, which is what says "this is a record, not a form".
                */
                color: active ? colour.fg : 'var(--fg)',
                border: `2px solid ${active ? colour.border : 'var(--border)'}`,
                opacity: readOnly && !active ? 0.45 : 1,
              }}
              onClick={() => void onMark(s, { note })}
            >
              {t(`status.${s}`)}
            </button>
          );
        })}
      </div>

      {needsDetail && (
        <>
          <label style={ui.label} htmlFor="note">
            {t('att.card.noteLabel')}{' '}
            <span style={ui.subtle}>{t('att.card.noteOptional')}</span>
          </label>
          <input
            id="note"
            style={ui.input}
            value={note}
            /*
              Frozen while correcting a closed sheet. The note is what
              happened in the room that morning, written by whoever was
              standing in it; an override is a status decision made at a desk
              in March, and its own justification goes to the AuditLog, not
              over the top of somebody else's sentence.
            */
            disabled={readOnly || overrideMode}
            placeholder={t('att.card.notePlaceholder')}
            onChange={(e) => setNote(e.target.value)}
            onBlur={() => status && void onMark(status, { note })}
          />
        </>
      )}

      {/*
        Stepping between children is two round icons; the way OUT of the walk
        keeps its words. The pair is always both buttons, the first one merely
        faded on the first child — a button that disappears takes the next one
        with it, sideways, under a thumb already on its way down.
      */}
      <div
        style={{
          display: 'flex',
          gap: 12,
          marginTop: 16,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <button
          style={{
            ...ui.roundIconButton,
            ...(onPrev ? null : { opacity: 0.35, cursor: 'default' }),
          }}
          disabled={!onPrev}
          title={t('att.card.prev')}
          aria-label={t('att.card.prev')}
          onClick={() => onPrev?.()}
        >
          <ArrowLeftIcon />
        </button>
        <button
          style={ui.roundIconButton}
          /*
            On the last card this arrow is the END of the pass, not a step to
            another child — and now that a swipe WRAPS instead of leaving the
            walk, it is also the only control here that gets you out. It says
            so in words, in both places a label can be read from.
          */
          title={index + 1 >= total ? t('att.card.finish') : t('att.card.next')}
          aria-label={
            index + 1 >= total ? t('att.card.finish') : t('att.card.next')
          }
          onClick={onNext}
        >
          <ForwardArrow size={18} />
        </button>
      </div>

      {/*
        The gesture, said once in words, under the control it accelerates.
        A swipe nobody knows about is a swipe nobody uses — and this is the
        only place in the app where one exists, so there is no convention to
        rely on. Hidden on a pointer device, where there is nothing to flick.
      */}
      <div
        className="touch-only"
        style={{ ...ui.subtle, textAlign: 'center', marginTop: 10 }}
      >
        {t('att.card.swipeHint')}
      </div>
    </div>
  );
}

/**
 * ════════════════════════════════════════════════════════════════
 *  WHAT IS ABOUT TO BE CHANGED, AND — IF IT NEEDS ONE — WHY
 * ════════════════════════════════════════════════════════════════
 *
 * A BOTTOM SHEET, not a native dialog and not an inline card. This is used
 * one-handed on a phone: the panel rises from the edge the thumb is already
 * at, and the register stays visible behind it so the reader keeps their
 * place in a class of thirty. (A browser may also suppress window.confirm
 * entirely — see submitControl — which would make a correction silently do
 * nothing.)
 *
 * THE REASON IS OPTIONAL. It was mandatory, and what a mandatory box produced
 * was the word "sửa": a sentence typed to get past a gate is not a record of
 * anything. What actually answers "ai sửa điểm danh của con tôi?" is written
 * whether or not anybody types — who, when, from which status to which — and
 * it is now readable in the app by the whole team (see AttendanceHistorySheet).
 * The box stays for the corrections that genuinely need a sentence.
 *
 * SO WHY KEEP THE STEP AT ALL? Because the mistake it catches is not a
 * missing justification, it is the WRONG ROW: a click landing one line off in
 * a table of thirty children. "An — đang ghi Có mặt → đổi thành Vắng không
 * phép" is checkable at a glance, and it is the only thing standing between a
 * mis-click and an audited change to a child's record.
 */
function OverrideConfirm({
  draft,
  busy,
  onCancel,
  onSave,
  t,
}: {
  draft: OverrideDraft;
  busy: boolean;
  onCancel: () => void;
  onSave: (reason: string) => void;
  t: Translate;
}) {
  const [reason, setReason] = useState('');
  const target = STATUS_COLOR[draft.to];

  return (
    <BottomSheet
      title={t('att.override.title')}
      subtitle={t('att.override.was', { status: statusLabel(t, draft.from) })}
      onClose={busy ? () => undefined : onCancel}
      footer={
        <>
          <button
            style={{ ...ui.button, marginTop: 0, width: 'auto' }}
            disabled={busy}
            onClick={() => onSave(reason.trim())}
          >
            {busy ? t('att.override.saving') : t('att.override.go')}
          </button>
          <button
            style={{ ...ui.secondaryButton, marginTop: 0 }}
            disabled={busy}
            onClick={onCancel}
          >
            {t('common.cancel')}
          </button>
        </>
      }
    >
      {/* The child and the new status, big — this is the line being checked. */}
      <div style={{ fontSize: 17 }}>
        {t('att.override.target', {
          name: draft.fullName,
          status: statusLabel(t, draft.to),
        })}
      </div>

      <span
        style={{
          ...ui.statusTag,
          display: 'inline-block',
          marginTop: 10,
          background: target.bg,
          color: target.fg,
          borderColor: target.border,
        }}
      >
        {statusLabel(t, draft.to)}
      </span>

      <div style={{ ...ui.subtle, marginTop: 8 }}>
        {t('att.override.keepsNote')} {t('att.override.logged')}
      </div>

      <label style={ui.label} htmlFor="override-reason">
        {t('att.override.reason')}{' '}
        <span style={ui.subtle}>{t('att.override.reasonOptional')}</span>
      </label>
      <input
        id="override-reason"
        style={ui.input}
        value={reason}
        /*
          Focused on open, because for the people who DO want to type a
          sentence this is the only field here — and for everybody else the
          save button is one tap away regardless.
        */
        autoFocus
        disabled={busy}
        placeholder={t('att.override.reasonPlaceholder')}
        onChange={(e) => setReason(e.target.value)}
        onKeyDown={(e) => {
          // Enter saves. The panel holds one input and one decision; making
          // somebody reach for a button after typing a reason is a step for
          // nothing.
          if (e.key === 'Enter' && !busy) onSave(reason.trim());
        }}
      />
    </BottomSheet>
  );
}

function StatusBanners({
  sheet,
  pending,
  overrideMode,
  t,
}: {
  sheet: CachedSheet;
  pending: number;
  overrideMode: boolean;
  t: Translate;
}) {
  const drift = Math.abs(sheet.clockOffsetMs);

  return (
    <>
      {sheet.status !== 'OPEN' && (
        <div
          className="rise"
          /*
            AMBER, NOT RED, for the reader who can do something about it. Red
            is "this screen has stopped being a form"; for the Ban học vụ it
            has not — it has become a different one. The two sentences it
            replaces told them to contact themselves.
          */
          style={{
            ...ui.banner,
            ...(overrideMode ? ui.warnBanner : ui.dangerBanner),
          }}
        >
          {overrideMode
            ? t('att.bannerOverride')
            : sheet.status === 'SUBMITTED'
              ? t('att.bannerSubmitted')
              : t('att.bannerLocked')}
        </div>
      )}

      {pending > 0 && (
        <div
          className="rise"
          style={{ ...ui.banner, ...ui.warnBanner }}
        >
          <b>{t('att.bannerPendingLead', { count: pending })}</b>{' '}
          {t('att.bannerPendingBody')}
        </div>
      )}

      {/*
        A phone whose clock is minutes out still marks people correctly,
        because the offset is applied — but the catechist should know, since
        every "đúng giờ / trễ" they see on screen depends on it.
      */}
      {drift > 60_000 && (
        <div style={{ ...ui.banner, ...ui.warnBanner }}>
          {t('att.clockDrift', { minutes: Math.round(drift / 60_000) })}
        </div>
      )}
    </>
  );
}

/**
 * Why a write to IndexedDB failed, in the reader's language.
 *
 * The one failure this app can name gets its own sentence; anything else
 * falls back to the general one PLUS the browser's own message, which is in
 * whatever language the browser speaks and is the only clue there will be
 * about a quota or a corrupted store.
 */
function describeWriteFailure(error: unknown, t: Translate): string {
  if (error instanceof SheetNotCachedError) return t('att.notDownloaded');
  return error instanceof Error
    ? `${t('att.writeFailed')}: ${error.message}`
    : t('att.writeFailed');
}

