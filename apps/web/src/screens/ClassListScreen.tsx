import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { SessionType } from '@benhai/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, ownedSheets } from '../db/offline-db';
import {
  downloadSheet,
  fetchCurrentSession,
  fetchMyClasses,
  pushSheet,
} from '../lib/attendance-api';
import { formatDate, formatTime } from '../lib/format';
import { ForwardArrow } from '../lib/icons';
import { AppHeader } from '../lib/AppHeader';
import { Avatar } from '../lib/Avatar';
import { AttendanceTabs } from '../lib/AttendanceTabs';
import { useT, type MessageKey, type Translate } from '../lib/i18n';
import { ui } from '../lib/ui';

/**
 * Pick a class, download it, go and take attendance.
 *
 * The list comes from the server already filtered: a catechist is never sent
 * the names of classes they do not teach, so there is nothing here to hide in
 * the UI. See AttendanceService.listMyClasses.
 *
 * There is no week picker. This screen does exactly one thing — attendance
 * for THIS week — and reviewing earlier weeks is the OTHER half of the same
 * section, reached by the two-option switch across the top (AttendanceTabs).
 * A fifty-option dropdown in front of the one action that has to be fast on a
 * Sunday morning is fifty chances to mark the wrong week; a switch with two
 * options, neither of which changes what a tap on a child does, is not.
 */
export function ClassListScreen({
  onOpenSheet,
}: {
  onOpenSheet: (sheetId: string) => void;
}) {
  const t = useT();
  const [busyClassId, setBusyClassId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const classes = useQuery({ queryKey: ['my-classes'], queryFn: fetchMyClasses });
  const session = useQuery({
    queryKey: ['session-current'],
    queryFn: fetchCurrentSession,
  });

  /**
   * Sheets already on this phone, BELONGING TO THIS ACCOUNT. Shown without a
   * network call, because the realistic Sunday is: no usable signal, and the
   * only thing that matters is getting back into the sheet downloaded last
   * night.
   *
   * `ownedSheets` and not the whole table: signing out does not clear
   * IndexedDB, so on a shared phone the raw table holds whatever the last
   * person downloaded — and the merge below deliberately surfaces cached
   * sheets the server did not list, which would put their class on this
   * screen. See version 4 in offline-db.ts.
   */
  const cached = useLiveQuery(() => ownedSheets(), []);

  /**
   * How many edits each cached sheet is still holding on this phone.
   *
   * Counted HERE, on the screen a catechist passes through on the way in.
   * Unsent work is invisible by nature — it looks exactly like sent work
   * until someone goes looking — and the moment it matters most is the moment
   * before somebody taps a button that talks to the server.
   */
  const pendingBySheet = useLiveQuery(async () => {
    const rows = await db.attendance.where('synced').equals(0).toArray();
    return rows.reduce<Record<string, number>>((acc, row) => {
      acc[row.sheetId] = (acc[row.sheetId] ?? 0) + 1;
      return acc;
    }, {});
  }, []);

  type PendingAction = 'sync' | 'download' | 'discard';

  /**
   * The three ways out of "this phone is holding edits the office cannot see".
   *
   * They are offered as three NAMED buttons rather than resolved by a rule,
   * because only the catechist knows which is true: the marks on this phone
   * are the good ones, the marks on the server are the good ones, or both
   * matter and the phone's should go up first. Guessing on their behalf is
   * how a Sunday's work disappears.
   */
  async function runFor(
    sheet: { sheetId: string; classGroupId: string; className: string },
    action: PendingAction,
  ) {
    setBusyClassId(sheet.classGroupId);
    setError(null);
    setNotice(null);
    try {
      if (action === 'sync') {
        const r = await pushSheet(sheet.sheetId);
        setNotice(
          r.stale > 0
            ? t('classes.pushedStale', {
                className: sheet.className,
                count: r.pushed,
                stale: r.stale,
              })
            : t('classes.pushed', {
                className: sheet.className,
                count: r.pushed,
              }),
        );
      } else if (action === 'download') {
        await downloadSheet(sheet.classGroupId);
        setNotice(t('classes.downloaded', { className: sheet.className }));
      } else {
        await downloadSheet(sheet.classGroupId, null, {
          overwriteLocalEdits: true,
        });
        setNotice(t('classes.discarded', { className: sheet.className }));
      }
    } catch (e) {
      setError(
        t('classes.actionFailed', {
          className: sheet.className,
          reason: e instanceof Error ? e.message : String(e),
        }),
      );
    } finally {
      setBusyClassId(null);
    }
  }

  /**
   * ════════════════════════════════════════════════════════════════
   *  ONE LIST OF CLASSES — NOT ONE LIST PER DATA SOURCE
   * ════════════════════════════════════════════════════════════════
   *
   * There used to be two sections: "Lớp bạn phụ trách" (from the server) and
   * "Đã có sẵn trên máy" (from IndexedDB). The split was about where the
   * bytes came from, which is the app's problem and not the catechist's — and
   * a catechist with one class saw that class listed twice.
   *
   * The offline requirement that produced the split is real and is kept: the
   * cached rows are merged in, so with no signal at all `classes` fails, this
   * list is built from the phone alone, and the sheet downloaded last night
   * still opens.
   */
  const rows = (() => {
    const sheetsFor = (classGroupId: string) =>
      (cached ?? []).filter((s) => s.classGroupId === classGroupId);

    const currentDate = session.data?.date ?? null;
    const list = (classes.data ?? []).map((c) => {
      const sheets = sheetsFor(c.classGroupId);
      /**
       * Only a sheet for THIS session may be opened straight from the cache.
       * Last week's sheet is still on the phone and still openable — but as
       * an explicitly labelled second action, never as the big button on the
       * screen someone opens at 08:00 on Sunday.
       */
      const sheet = currentDate
        ? (sheets.find((s) => s.date === currentDate) ?? null)
        : (sheets[0] ?? null);

      return {
        key: c.classGroupId,
        classGroupId: c.classGroupId,
        className: c.name,
        detail: `${c.divisionName} · ${t('classes.studentCount', { count: c.studentCount })}`,
        sheet,
        others: sheets.filter(
          (s) => s.sheetId !== sheet?.sheetId,
        ) as NonNullable<typeof cached>,
      };
    });

    // Cached sheets for a class the server did not list — offline, or a class
    // this catechist no longer runs. Either way the data is on the phone and
    // hiding it would strand whatever is unsent inside it.
    const listed = new Set(list.map((r) => r.classGroupId));
    const extras = (cached ?? [])
      .filter((s) => !listed.has(s.classGroupId))
      .map((s) => ({
        key: s.sheetId,
        classGroupId: s.classGroupId,
        className: s.className,
        detail: `${formatDate(s.date)} · ${t(sheetStatusKey(s.status))}`,
        sheet: s,
        others: [] as NonNullable<typeof cached>,
      }));

    return [...list, ...extras];
  })();

  const pendingFor = (sheetId: string | undefined) =>
    sheetId ? (pendingBySheet?.[sheetId] ?? 0) : 0;

  async function open(classGroupId: string) {
    setBusyClassId(classGroupId);
    setError(null);
    try {
      // No sessionId: the server resolves this week's session itself, so the
      // phone and the server can never disagree about which week it is.
      const payload = await downloadSheet(classGroupId);
      onOpenSheet(payload.sheetId);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('classes.openFailed'));
    } finally {
      setBusyClassId(null);
    }
  }

  return (
    <main className="page">
      <AppHeader
        title={t('classes.title')}
        subtitle={
          <>
            {session.isLoading && t('classes.resolvingSession')}
            {session.isSuccess && (
              <>
                {t('classes.session')} <b>{formatDate(session.data.date)}</b>
                {session.data.title ? ` — ${session.data.title}` : ''} ·{' '}
                {t('classes.startsAt')} {formatTime(session.data.startAt)}
              </>
            )}
          </>
        }
      />

      <AttendanceTabs current="today" />

      {session.isError && <div style={ui.error}>{t('classes.noSession')}</div>}

      {/*
        THE WEEK THE PARISH IS OFF, SAID OUT LOUD.

        The server hands back today's session even when it is cancelled, and
        it refuses to open a sheet for one — so without this line a catechist
        would tap their class on the Sunday of Tết and be told only that
        something failed. The reason is the sentence they will be asked for
        by whoever is standing next to them.
      */}
      {session.isSuccess && session.data.sessionType === SessionType.CANCELLED && (
        <div style={{ ...ui.banner, ...ui.warnBanner }}>
          {t('classes.cancelledWeek', {
            reason: session.data.cancelReason ?? t('weeks.noReason'),
          })}
        </div>
      )}

      <div style={{ ...ui.banner, ...ui.infoBanner }}>
        <b>{t('classes.wifiLead')}</b> {t('classes.wifiBody')}
      </div>

      <section style={{ ...ui.card, padding: 0, overflow: 'hidden' }}>
        {classes.isLoading && rows.length === 0 && (
          <p style={{ ...ui.subtle, padding: 16, margin: 0 }}>
            {t('common.loading')}
          </p>
        )}
        {rows.length === 0 && !classes.isLoading && (
          <p style={{ ...ui.subtle, padding: 16, margin: 0 }}>
            {classes.isError
              ? t('classes.noneCached')
              : t('classes.noAssignment')}
          </p>
        )}

        {rows.map((row) => {
          const pending = pendingFor(row.sheet?.sheetId);
          const busy = busyClassId === row.classGroupId;
          return (
            <div key={row.key}>
              <button
                style={{
                  ...ui.row,
                  minHeight: 60,
                  ...(pending > 0
                    ? { background: ui.unsyncedSurface.background }
                    : null),
                }}
                disabled={busyClassId !== null}
                onClick={() =>
                  row.sheet
                    ? onOpenSheet(row.sheet.sheetId)
                    : void open(row.classGroupId)
                }
              >
                {/*
                  The last word of a class name is its NUMBER — "Thiếu Nhi 2"
                  becomes a 2 — which is exactly the marker wanted here. The
                  same component that puts a child's initial in a circle; see
                  lib/Avatar.tsx.
                */}
                <Avatar name={row.className} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <b style={{ fontSize: 15.5 }}>{row.className}</b>
                  <div style={ui.subtle}>{row.detail}</div>
                  {pending > 0 && (
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 600,
                        color: 'var(--warn)',
                      }}
                    >
                      {t('classes.pendingRow', { count: pending })}
                    </div>
                  )}
                </span>
                <span
                  style={{
                    ...ui.subtle,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    flexShrink: 0,
                  }}
                >
                  {busy
                    ? t('classes.downloading')
                    : row.sheet
                      ? t('common.open')
                      : t('classes.downloadOpen')}
                  {!busy && <ForwardArrow />}
                </span>
              </button>

              {/* Sheets from earlier Sundays, still on the phone. */}
              {row.others.map((old) => (
                <button
                  key={old.sheetId}
                  style={{ ...ui.row, paddingLeft: 22 }}
                  onClick={() => onOpenSheet(old.sheetId)}
                >
                  <span style={{ flex: 1, minWidth: 0, ...ui.subtle }}>
                    {t('classes.session')} {formatDate(old.date)} ·{' '}
                    {t(sheetStatusKey(old.status))}
                    {pendingFor(old.sheetId) > 0 && (
                      <b style={{ color: 'var(--warn)' }}>
                        {' '}
                        ·{' '}
                        {t('att.menu.pushPending', {
                          count: pendingFor(old.sheetId),
                        })}
                      </b>
                    )}
                  </span>
                  <span style={ui.subtle}>{t('common.open')}</span>
                </button>
              ))}

              {pending > 0 && row.sheet && (
                <PendingChoices
                  sheet={row.sheet}
                  pending={pending}
                  busy={busyClassId !== null}
                  t={t}
                  onRun={(kind) => void runFor(row.sheet!, kind)}
                />
              )}
            </div>
          );
        })}
        {/*
          The three pending-changes actions each report what they DID, and
          until now they reported it to a state variable nobody rendered: a
          catechist pressed "Đồng bộ", the amber block vanished, and the
          screen never said whether ten changes had gone up or zero. The
          count is the whole reason the panel exists.
        */}
        {notice && (
          <div
            className="rise"
            style={{ ...ui.banner, ...ui.infoBanner, margin: '0 16px 12px' }}
          >
            {notice}
          </div>
        )}
        {error && (
          <div className="rise" style={{ ...ui.error, padding: '0 16px 12px' }}>
            {error}
          </div>
        )}
      </section>

    </main>
  );
}

/**
 * Named choices, not a clever default.
 *
 * "Hủy đồng bộ" asks twice. It is the only one of the three that destroys
 * work, and it destroys work that exists nowhere else — a mis-tap here costs
 * a morning of marking, with nothing to recover it from.
 */
function PendingChoices({
  sheet,
  pending,
  busy,
  t,
  onRun,
}: {
  sheet: { className: string };
  pending: number;
  busy: boolean;
  t: Translate;
  onRun: (action: 'sync' | 'download' | 'discard') => void;
}) {
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);

  return (
    <div
      className="rise"
      style={{
        ...ui.banner,
        background: ui.unsyncedSurface.background,
        border: `1px solid ${ui.unsyncedSurface.borderColor}`,
        color: 'var(--warn-fg)',
        marginTop: 0,
      }}
    >
      <b>{t('classes.pendingLead', { count: pending })}</b>{' '}
      {t('classes.pendingBody')}
      <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
        <button
          style={{ ...ui.secondaryButton, width: '100%' }}
          disabled={busy}
          onClick={() => onRun('sync')}
        >
          {t('classes.doSync', { count: pending })}
        </button>
        <button
          style={{ ...ui.secondaryButton, width: '100%' }}
          disabled={busy}
          onClick={() => onRun('download')}
        >
          {t('classes.doDownload')}
        </button>

        {confirmingDiscard ? (
          <div
            className="rise"
            style={{
              border: '1px solid var(--danger-border)',
              background: 'var(--danger-bg)',
              borderRadius: 8,
              padding: 10,
            }}
          >
            <div style={{ color: 'var(--danger-strong)', fontWeight: 600 }}>
              {t('classes.discardConfirm', {
                count: pending,
                className: sheet.className,
              })}
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <button
                style={ui.dangerButton}
                disabled={busy}
                onClick={() => {
                  setConfirmingDiscard(false);
                  onRun('discard');
                }}
              >
                {t('classes.discardGo')}
              </button>
              <button
                style={ui.secondaryButton}
                disabled={busy}
                onClick={() => setConfirmingDiscard(false)}
              >
                {t('common.cancel')}
              </button>
            </div>
          </div>
        ) : (
          <button
            style={{ ...ui.dangerButton, width: '100%' }}
            disabled={busy}
            onClick={() => setConfirmingDiscard(true)}
          >
            {t('classes.doDiscard')}
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * The sheet's state as the DICTIONARY's key, not as a Vietnamese word baked
 * in here. The three values come from the server as codes; turning a code
 * into the reader's language is the dictionary's job, and doing it in this
 * file put one of the app's languages somewhere a translator would never
 * think to look.
 */
function sheetStatusKey(status: string): MessageKey {
  return status === 'SUBMITTED'
    ? 'sheet.SUBMITTED'
    : status === 'LOCKED'
      ? 'sheet.LOCKED'
      : 'sheet.OPEN';
}
