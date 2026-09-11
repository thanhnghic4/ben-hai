import { useState } from 'react';
import {
  ATTENDANCE_STATUS_ORDER,
  AttendanceStatus,
  isPresenceStatus,
} from '@benhai/shared';
import type { CachedStudent, LocalAttendance } from '../db/offline-db';
import { CloseIcon, HistoryIcon, UploadIcon } from '../lib/icons';
import { useT, type MessageKey } from '../lib/i18n';
import { STATUS_COLOR, ui } from '../lib/ui';
import { matchesName } from '../lib/vn-text';

/**
 * ════════════════════════════════════════════════════════════════
 *  THE WHOLE CLASS AS A TABLE — THE VIEW FOR A KEYBOARD AND A DESK
 * ════════════════════════════════════════════════════════════════
 *
 * The card walk marks one child at a time and is right for a thumb in a
 * churchyard. This is the other job entirely: thirty children and their
 * statuses ON ONE SCREEN, every status one click away, nothing hidden behind
 * a "next". It is what the Ban học vụ wants on Monday morning, what a
 * catechist wants when correcting four children at once, and what anybody
 * wants when the question is "who is missing" rather than "mark this child".
 *
 * IT WRITES THROUGH THE SAME `onMark` AS EVERY OTHER VIEW. There is no bulk
 * endpoint, no second path into IndexedDB, and no clever diffing — a click
 * here is exactly the tap the card makes, so the late/on-time rule, the
 * unsynced bookkeeping and the discard path behave identically. A table that
 * saved differently from the cards would be the one place the numbers
 * quietly disagreed.
 *
 * STILL NO NETWORK. Filtering and searching run over the roster already in
 * Dexie, like the latecomer search does.
 */

/**
 * The filter is by what the reader is LOOKING FOR, which is not the same set
 * as the four statuses: "chưa đồng bộ" is not a status at all, but it is the
 * single most common reason to open this view — somebody wants to see what
 * this device is still holding.
 */
type Filter = 'ALL' | 'UNSYNCED' | AttendanceStatus;

const FILTER_LABEL: Record<Filter, MessageKey> = {
  ALL: 'att.table.filterAll',
  UNSYNCED: 'att.table.filterUnsynced',
  PRESENT: 'status.PRESENT',
  LATE: 'status.LATE',
  ABSENT_EXCUSED: 'status.ABSENT_EXCUSED',
  ABSENT: 'status.ABSENT',
};

const FILTER_ORDER: Filter[] = [
  'ALL',
  ...ATTENDANCE_STATUS_ORDER,
  'UNSYNCED',
];

export function AttendanceTable({
  roster,
  byStudent,
  readOnly,
  overrideMode,
  busy,
  onMark,
  onPush,
  onDiscard,
  onHistory,
}: {
  roster: CachedStudent[];
  byStudent: Map<string, LocalAttendance>;
  readOnly: boolean;
  /**
   * The sheet is closed and this reader is an ADMIN or MANAGER. The status
   * buttons stay live and a click opens the reason card at the top of the
   * screen (see AttendanceScreen.mark); everything belonging to the offline
   * queue — the note box, the send and discard icons — does not, because
   * /attendance/sync refuses a closed sheet whoever is asking.
   *
   * THIS IS THE VIEW THE OFFICE ACTUALLY USES. Correcting a submitted sheet
   * is "which of these thirty rows is wrong", which is a question about a
   * grid, not about a card walk.
   */
  overrideMode: boolean;
  busy: boolean;
  onMark: (
    studentId: string,
    status: AttendanceStatus,
    extra?: { note?: string | null },
  ) => void;
  onPush: (studentId: string, fullName: string) => void;
  onDiscard: (studentId: string, fullName: string) => void;
  /** Open one child's edit history. Every role, every sheet state. */
  onHistory: (studentId: string, fullName: string) => void;
}) {
  const t = useT();
  const [filter, setFilter] = useState<Filter>('ALL');
  const [query, setQuery] = useState('');

  const statusOf = (student: CachedStudent) =>
    byStudent.get(student.id)?.status ?? AttendanceStatus.ABSENT;

  const trimmed = query.trim();
  const visible = roster.filter((student) => {
    if (trimmed) {
      const hit = matchesName(trimmed, {
        fullName: student.fullName,
        saintName: student.saintName,
        publicCode: student.publicCode,
      });
      if (!hit) return false;
    }
    if (filter === 'ALL') return true;
    if (filter === 'UNSYNCED') return byStudent.get(student.id)?.synced === 0;
    return statusOf(student) === filter;
  });

  const counts = {
    attended: roster.filter((s) => isPresenceStatus(statusOf(s))).length,
    excused: roster.filter((s) => statusOf(s) === AttendanceStatus.ABSENT_EXCUSED)
      .length,
  };
  const absent = roster.length - counts.attended - counts.excused;

  const countFor = (which: Filter) =>
    which === 'ALL'
      ? roster.length
      : which === 'UNSYNCED'
        ? roster.filter((s) => byStudent.get(s.id)?.synced === 0).length
        : roster.filter((s) => statusOf(s) === which).length;

  return (
    <>
      <div style={{ ...ui.banner, ...ui.neutralBanner }}>
        <b>{counts.attended}</b> {t('att.sum.attended')} · <b>{counts.excused}</b>{' '}
        {t('att.sum.excused')} · <b>{absent}</b> {t('att.sum.absent')}
      </div>

      <div style={{ ...ui.subtle, marginTop: 12 }}>{t('att.table.hint')}</div>

      <input
        style={{ ...ui.input, marginTop: 10 }}
        value={query}
        placeholder={t('att.table.search')}
        enterKeyHint="search"
        autoCapitalize="none"
        autoCorrect="off"
        onChange={(e) => setQuery(e.target.value)}
      />

      {/*
        Every filter carries its own COUNT, including the ones that are
        empty. A row of chips where "Đi trễ" is simply absent leaves the
        reader unsure whether nobody was late or whether the chip failed to
        render; "Đi trễ 0" answers it without being clicked.
      */}
      <div
        role="group"
        aria-label={t('att.table.col.status')}
        style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}
      >
        {FILTER_ORDER.map((option) => {
          const active = option === filter;
          const colour =
            option === 'ALL' || option === 'UNSYNCED'
              ? null
              : STATUS_COLOR[option];
          return (
            <button
              key={option}
              type="button"
              aria-pressed={active}
              style={{
                minHeight: 36,
                padding: '5px 12px',
                fontSize: 13.5,
                fontWeight: 700,
                borderRadius: 999,
                cursor: 'pointer',
                background: active
                  ? (colour?.bg ?? 'var(--accent-bg)')
                  : 'transparent',
                color: active
                  ? (colour?.fg ?? 'var(--accent)')
                  : 'var(--fg-muted)',
                border: `1px solid ${
                  active ? (colour?.border ?? 'var(--accent-border)') : 'var(--border)'
                }`,
              }}
              onClick={() => setFilter(option)}
            >
              {t(FILTER_LABEL[option])} {countFor(option)}
            </button>
          );
        })}
      </div>

      <div style={{ ...ui.subtle, marginTop: 8 }}>
        {t('att.table.showing', { count: visible.length, total: roster.length })}
      </div>

      <div className="table-wrap" style={{ marginTop: 8 }}>
        <table className="roster-table">
          <thead>
            <tr>
              <th className="col-index" scope="col">
                {t('att.table.col.index')}
              </th>
              <th scope="col">{t('att.table.col.student')}</th>
              <th scope="col">{t('att.table.col.code')}</th>
              <th scope="col">{t('att.table.col.status')}</th>
              <th scope="col">{t('att.table.col.note')}</th>
              <th scope="col">{t('att.table.col.sync')}</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((student) => (
              <Row
                key={student.id}
                student={student}
                /*
                  The number is the child's place in the CLASS, not in the
                  filtered list. A table showing four late children numbered
                  1–4 invites somebody to read "4 em đi trễ" off the wrong
                  column; the roster position is the one that means something
                  and the one that matches the card walk's counter.
                */
                index={roster.indexOf(student) + 1}
                record={byStudent.get(student.id)}
                readOnly={readOnly}
                overrideMode={overrideMode}
                busy={busy}
                onMark={onMark}
                onPush={onPush}
                onDiscard={onDiscard}
                onHistory={onHistory}
              />
            ))}
            {visible.length === 0 && (
              <tr>
                <td colSpan={6} style={{ ...ui.subtle, padding: 16 }}>
                  {t('att.table.empty')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Row({
  student,
  index,
  record,
  readOnly,
  overrideMode,
  busy,
  onMark,
  onPush,
  onDiscard,
  onHistory,
}: {
  student: CachedStudent;
  index: number;
  record: LocalAttendance | undefined;
  readOnly: boolean;
  overrideMode: boolean;
  busy: boolean;
  onMark: (
    studentId: string,
    status: AttendanceStatus,
    extra?: { note?: string | null },
  ) => void;
  onPush: (studentId: string, fullName: string) => void;
  onDiscard: (studentId: string, fullName: string) => void;
  onHistory: (studentId: string, fullName: string) => void;
}) {
  const t = useT();
  const status = record?.status ?? AttendanceStatus.ABSENT;
  const unsynced = record?.synced === 0;

  /**
   * The note is edited locally and written on BLUR, not on every keystroke.
   *
   * Per keystroke it would push a row into "unsynced" the moment a cursor
   * landed in the field, and typing a six-word note would rewrite the record
   * thirty times — each one a new `clientUpdatedAt` that the merge on the
   * server then has to reason about. Blur is the moment the person is done.
   */
  const stored = record?.note ?? '';
  const [note, setNote] = useState(stored);
  /**
   * The stored note ARRIVES LATE, and the draft has to follow it.
   *
   * The roster and the attendance records are two separate live queries, so
   * this row very often mounts with no record at all and then receives one a
   * frame later. Seeding the field once at mount would show an empty note
   * box for every child who already had a note — and then quietly overwrite
   * the real note with the blank the moment somebody clicked a status.
   *
   * Adjusted during render (the pattern React documents for exactly this)
   * rather than in an effect, so the field never paints with the wrong
   * value. It cannot fight the typist: writing a note updates the record to
   * what was typed, which moves `seen` with it.
   */
  const [seen, setSeen] = useState(stored);
  if (stored !== seen) {
    setSeen(stored);
    setNote(stored);
  }

  return (
    <tr className={unsynced ? 'is-unsynced' : undefined}>
      <td className="col-index">{index}</td>
      <td>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            {/* Saint name above, the way the name is actually said. */}
            <div style={ui.subtle}>{student.saintName}</div>
            <b>{student.fullName}</b>
          </div>
          {/*
            ON THE NAME, not in a column of its own. A seventh column would
            cost every row width on the one view that is already the widest
            thing in the app — and the question this answers ("what happened
            to THIS child?") is about the name it sits beside.
          */}
          <button
            type="button"
            style={{ ...ui.rowIconButton, color: 'var(--fg-muted)' }}
            title={t('audit.buttonFor', { name: student.fullName })}
            aria-label={t('audit.buttonFor', { name: student.fullName })}
            onClick={() => onHistory(student.id, student.fullName)}
          >
            <HistoryIcon />
          </button>
        </div>
      </td>
      <td style={{ ...ui.subtle, whiteSpace: 'nowrap' }}>{student.publicCode}</td>
      <td>
        <div style={{ display: 'flex', gap: 4 }}>
          {ATTENDANCE_STATUS_ORDER.map((option) => {
            const colour = STATUS_COLOR[option];
            const active = option === status;
            return (
              <button
                key={option}
                type="button"
                disabled={readOnly}
                aria-pressed={active}
                aria-label={t('att.table.setStatus', {
                  name: student.fullName,
                  status: t(`status.${option}`),
                })}
                style={{
                  minHeight: 36,
                  padding: '5px 9px',
                  fontSize: 13,
                  fontWeight: 700,
                  lineHeight: 1.2,
                  borderRadius: 8,
                  whiteSpace: 'nowrap',
                  cursor: readOnly ? 'default' : 'pointer',
                  background: active ? colour.bg : 'transparent',
                  color: active ? colour.fg : 'var(--fg-muted)',
                  /*
                    The selected one is filled AND double-bordered. On a row
                    of four small buttons a fill alone is a weak signal at a
                    glance down thirty rows, and the whole point of the table
                    is being read down a column.
                  */
                  border: `${active ? 2 : 1}px solid ${
                    active ? colour.border : 'var(--border)'
                  }`,
                }}
                onClick={() => onMark(student.id, option, { note })}
              >
                {t(`status.${option}`)}
              </button>
            );
          })}
        </div>
      </td>
      <td>
        <input
          style={{
            ...ui.input,
            minWidth: 150,
            padding: '6px 8px',
            fontSize: 14,
          }}
          value={note}
          /*
            Frozen while correcting a closed sheet: the note is what happened
            in the room that morning, and the override carries it through
            untouched. The reason for the correction is a different field
            entirely, and it goes to the AuditLog.
          */
          disabled={readOnly || overrideMode}
          placeholder={t('att.table.notePlaceholder')}
          aria-label={`${t('att.table.col.note')} — ${student.fullName}`}
          onChange={(e) => setNote(e.target.value)}
          onBlur={() => {
            if (note !== (record?.note ?? '')) {
              onMark(student.id, status, { note });
            }
          }}
        />
      </td>
      <td>
        {unsynced && !readOnly && !overrideMode ? (
          <div style={{ display: 'flex', gap: 2 }}>
            <button
              style={{ ...ui.rowIconButton, color: 'var(--accent)' }}
              disabled={busy}
              title={t('att.pushRow', { name: student.fullName })}
              aria-label={t('att.pushRow', { name: student.fullName })}
              onClick={() => onPush(student.id, student.fullName)}
            >
              <UploadIcon size={18} />
            </button>
            <button
              style={{ ...ui.rowIconButton, color: 'var(--danger)' }}
              disabled={busy}
              title={t('att.discardRow', { name: student.fullName })}
              aria-label={t('att.discardRow', { name: student.fullName })}
              onClick={() => onDiscard(student.id, student.fullName)}
            >
              <CloseIcon />
            </button>
          </div>
        ) : (
          <span style={ui.subtle}>
            {unsynced ? t('att.unsyncedShort') : t('att.table.synced')}
          </span>
        )}
      </td>
    </tr>
  );
}
