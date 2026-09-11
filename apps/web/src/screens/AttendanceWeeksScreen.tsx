import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AttendanceStatus,
  SessionType,
  SheetStatus,
  type AttendanceWeekClass,
  type AttendanceWeekSummary,
} from '@benhai/shared';
import { AppHeader } from '../lib/AppHeader';
import { AttendanceTabs } from '../lib/AttendanceTabs';
import { downloadSheet } from '../lib/attendance-api';
import { formatDate } from '../lib/format';
import { ForwardArrow } from '../lib/icons';
import { statusLabel, useT, type Translate } from '../lib/i18n';
import {
  fetchAcademicYears,
  fetchWeekDetail,
  fetchWeeks,
} from '../lib/sessions-api';
import { statusColor, ui } from '../lib/ui';

/**
 * ════════════════════════════════════════════════════════════════
 *  WHICH WEEKS HAVE BEEN MARKED — THE OTHER HALF OF THE APP
 * ════════════════════════════════════════════════════════════════
 *
 * The class list does THIS week and says so in its own file: no week picker,
 * because a fifty-option dropdown on the screen someone opens at 08:00 in a
 * churchyard is fifty chances to mark the wrong Sunday. This is where the
 * other question goes, and until now it went nowhere at all.
 *
 * WHY IT MATTERS MORE THAN IT LOOKS. A sheet nobody opens does not stay
 * blank: it auto-locks at 23:59 on the following Saturday holding the
 * "everyone absent" default, and that becomes the record. A week nobody
 * noticed was missed is a week where a whole class is marked absent, in every
 * child's score, on the report the parents read. The only defence is being
 * able to look — so the screen leads with what is MISSING, not with what is
 * done.
 *
 * ONLINE ONLY, and deliberately not cached. This is a desk question asked
 * with a network, and a stale answer to "has anything been missed" is worse
 * than no answer: it is the one screen a person opens precisely to be told
 * something is wrong.
 */
export function AttendanceWeeksScreen({
  onOpenSheet,
}: {
  onOpenSheet: (sheetId: string) => void;
}) {
  const t = useT();
  const [openWeek, setOpenWeek] = useState<string | null>(null);
  const [yearId, setYearId] = useState<string | null>(null);

  /**
   * ════════════════════════════════════════════════════════════════
   *  ONE YEAR AT A TIME, AND THE CURRENT ONE BY DEFAULT
   * ════════════════════════════════════════════════════════════════
   *
   * This screen used to list every session in the database. That was only
   * ever survivable because there was one academic year — and there was one
   * only because nothing could create a second, so the parish kept stretching
   * the first. The result: a catechist opening this screen was handed every
   * Sunday since the app was installed, all of them equally red.
   *
   * The list of years arrives ALREADY SCOPED — a catechist is sent the
   * current year and nothing else — so the picker below simply does not
   * appear for them, and nothing in this file has to know their role. Asking
   * the role in a React component is how a rule ends up with two answers.
   */
  const years = useQuery({
    queryKey: ['academic-years'],
    queryFn: fetchAcademicYears,
  });

  const weeks = useQuery({
    queryKey: ['attendance-weeks', yearId],
    queryFn: () => fetchWeeks(yearId),
  });

  const selected =
    years.data?.find((y) => y.academicYearId === yearId) ??
    years.data?.find((y) => y.isCurrent) ??
    years.data?.[0] ??
    null;

  return (
    <main className="page">
      <AppHeader
        title={t('weeks.title')}
        subtitle={
          selected
            ? t('weeks.subtitleYear', { year: selected.name })
            : t('weeks.subtitle')
        }
      />

      <AttendanceTabs current="weeks" />

      {/*
        Rendered only when there is more than one year to choose between —
        which, for a huynh trưởng, there never is. A dropdown holding a single
        option is a control that asks a question it cannot answer.
      */}
      {(years.data?.length ?? 0) > 1 && (
        <section style={ui.card}>
          <label style={{ ...ui.label, marginTop: 0 }} htmlFor="weeks-year">
            {t('weeks.yearPicker')}
          </label>
          <select
            id="weeks-year"
            style={ui.input}
            value={selected?.academicYearId ?? ''}
            onChange={(e) => {
              setYearId(e.target.value);
              // Collapse: the open week belongs to the year being left, and
              // leaving it expanded would show one year's classes under
              // another year's heading.
              setOpenWeek(null);
            }}
          >
            {(years.data ?? []).map((y) => (
              <option key={y.academicYearId} value={y.academicYearId}>
                {y.isCurrent ? t('weeks.yearCurrent', { year: y.name }) : y.name}
              </option>
            ))}
          </select>
          {selected && !selected.isCurrent && (
            <div style={{ ...ui.banner, ...ui.neutralBanner }}>
              {t('weeks.pastYear')}
            </div>
          )}
        </section>
      )}

      {weeks.isError && <div style={ui.error}>{t('weeks.loadFailed')}</div>}

      <section style={{ ...ui.card, padding: 0, overflow: 'hidden' }}>
        {weeks.isLoading && (
          <p style={{ ...ui.subtle, padding: 16, margin: 0 }}>
            {t('common.loading')}
          </p>
        )}
        {weeks.isSuccess && weeks.data.length === 0 && (
          <p style={{ ...ui.subtle, padding: 16, margin: 0 }}>
            {t('weeks.empty')}
          </p>
        )}

        {(weeks.data ?? []).map((week) => (
          <WeekRow
            key={week.sessionId}
            week={week}
            expanded={openWeek === week.sessionId}
            onToggle={() =>
              setOpenWeek(openWeek === week.sessionId ? null : week.sessionId)
            }
            onOpenSheet={onOpenSheet}
            t={t}
          />
        ))}
      </section>
    </main>
  );
}

/**
 * One week, closed. The line under the date is the whole point of the screen,
 * so it says the WORST thing that is true — classes nobody opened first,
 * sheets left unsubmitted second, and "đủ" only when there is nothing else to
 * report.
 */
function WeekRow({
  week,
  expanded,
  onToggle,
  onOpenSheet,
  t,
}: {
  week: AttendanceWeekSummary;
  expanded: boolean;
  onToggle: () => void;
  onOpenSheet: (sheetId: string) => void;
  t: Translate;
}) {
  const cancelled = week.sessionType === SessionType.CANCELLED;
  const state = weekState(week);

  return (
    <div>
      <button style={ui.row} onClick={onToggle} disabled={cancelled}>
        <span style={{ flex: 1, minWidth: 0 }}>
          <b style={cancelled ? { color: 'var(--fg-muted)' } : undefined}>
            {formatDate(week.date)}
          </b>
          {week.title && <span style={ui.subtle}> · {week.title}</span>}
          <div style={{ ...ui.subtle, color: state.color, fontWeight: 600 }}>
            {cancelled
              ? t('weeks.cancelled', {
                  reason: week.cancelReason ?? t('weeks.noReason'),
                })
              : state.text(t, week)}
          </div>
        </span>
        {!cancelled && (
          <span style={{ ...ui.subtle, flexShrink: 0 }}>
            {expanded ? t('weeks.collapse') : t('weeks.expand')}
          </span>
        )}
      </button>

      {expanded && !cancelled && (
        <WeekClasses sessionId={week.sessionId} onOpenSheet={onOpenSheet} t={t} />
      )}
    </div>
  );
}

/**
 * The classes of one week, fetched only when the week is opened.
 *
 * Fifty weeks × thirty classes is a payload nobody's phone should pay for to
 * answer a question about one Sunday, so the list is summaries and the detail
 * is a second request. React Query keys it by session, so re-opening a week
 * already looked at costs nothing.
 */
function WeekClasses({
  sessionId,
  onOpenSheet,
  t,
}: {
  sessionId: string;
  onOpenSheet: (sheetId: string) => void;
  t: Translate;
}) {
  const detail = useQuery({
    queryKey: ['attendance-week', sessionId],
    queryFn: () => fetchWeekDetail(sessionId),
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  /**
   * Opening a past week goes through the SAME download path as a Sunday
   * morning — POST /attendance/open with the session named. It is the one
   * door that may create a sheet, it applies the lock state, and it writes
   * the payload to IndexedDB, so the screen that follows behaves identically
   * whether the sheet is from today or from October.
   */
  async function open(row: AttendanceWeekClass) {
    setBusy(row.classGroupId);
    setError(null);
    try {
      const payload = await downloadSheet(row.classGroupId, sessionId);
      onOpenSheet(payload.sheetId);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('classes.openFailed'));
    } finally {
      setBusy(null);
    }
  }

  if (detail.isLoading) {
    return (
      <p style={{ ...ui.subtle, padding: '8px 16px 12px', margin: 0 }}>
        {t('common.loading')}
      </p>
    );
  }
  if (detail.isError || !detail.data) {
    return (
      <div style={{ ...ui.error, padding: '0 16px 12px' }}>
        {t('weeks.loadFailed')}
      </div>
    );
  }

  return (
    <div style={{ background: 'var(--bg-sunken)' }}>
      {detail.data.classes.map((row) => (
        <button
          key={row.classGroupId}
          style={{ ...ui.row, paddingLeft: 22 }}
          disabled={busy !== null}
          onClick={() => void open(row)}
        >
          <span style={{ flex: 1, minWidth: 0 }}>
            <b>{row.className}</b>
            <span style={ui.subtle}> · {row.divisionName}</span>
            <div style={ui.subtle}>{sheetLine(row, t)}</div>
          </span>
          {/*
            ui.statusTag FIRST: it carries `border: 1px solid transparent`,
            and a shorthand spread after the tint would reset the very
            borderColor the tint is setting.
          */}
          <span style={{ ...ui.statusTag, ...sheetTagStyle(row) }}>
            {sheetTagLabel(row, t)}
          </span>
          <span style={{ ...ui.subtle, flexShrink: 0 }}>
            {busy === row.classGroupId ? t('classes.downloading') : <ForwardArrow />}
          </span>
        </button>
      ))}
      {error && (
        <div className="rise" style={{ ...ui.error, padding: '0 16px 12px' }}>
          {error}
        </div>
      )}
    </div>
  );
}

/**
 * WHO MARKED IT, or how it was marked.
 *
 * A submitted sheet names the person: "ai chốt bảng này" is the first
 * question asked about a week somebody disputes, and it is already in the
 * payload. A sheet that was never opened says exactly that — NOT "0 có mặt",
 * which would be a claim about the children rather than about the app.
 */
function sheetLine(row: AttendanceWeekClass, t: Translate): string {
  if (!row.sheetId) return t('weeks.neverOpened');
  if (!row.counts) return t('weeks.notSubmitted');

  const marked = [
    `${statusLabel(t, AttendanceStatus.PRESENT)} ${row.counts.PRESENT}`,
    `${statusLabel(t, AttendanceStatus.LATE)} ${row.counts.LATE}`,
    `${statusLabel(t, AttendanceStatus.ABSENT_EXCUSED)} ${row.counts.ABSENT_EXCUSED}`,
    `${statusLabel(t, AttendanceStatus.ABSENT)} ${row.counts.ABSENT}`,
  ].join(' · ');

  if (row.autoLocked) return `${t('weeks.autoLocked')} — ${marked}`;
  if (row.submittedByName) {
    return `${t('weeks.submittedBy', { name: row.submittedByName })} · ${marked}`;
  }
  return marked;
}

function sheetTagLabel(row: AttendanceWeekClass, t: Translate): string {
  if (!row.sheetId) return t('weeks.tagMissing');
  if (row.submittedAt) return t('sheet.SUBMITTED');
  if (row.status === SheetStatus.LOCKED) return t('weeks.tagAutoLocked');
  return t('sheet.OPEN');
}

/**
 * Colour by what it MEANS, not by the status word.
 *
 * A LOCKED sheet nobody submitted is the bad case and a SUBMITTED one is the
 * good case, even though both are "closed" — so the auto-locked sheet borrows
 * the absent tint and the submitted one the present tint, which is how every
 * other list in the app is read.
 */
function sheetTagStyle(row: AttendanceWeekClass) {
  if (row.submittedAt) {
    const c = statusColor(AttendanceStatus.PRESENT);
    return { background: c.bg, color: c.fg, borderColor: c.border };
  }
  if (!row.sheetId || row.autoLocked || row.status === SheetStatus.LOCKED) {
    return {
      background: 'var(--danger-bg)',
      color: 'var(--danger-strong)',
      borderColor: 'var(--danger-border)',
    };
  }
  return {
    background: 'var(--warn-bg)',
    color: 'var(--warn-fg)',
    borderColor: 'var(--warn-border)',
  };
}

/**
 * The one line the whole screen is scanned for.
 *
 * Past the deadline, a missing sheet is not "pending" — it is a class marked
 * absent for good unless somebody with the rights to override it does
 * something. That is why the wording and the colour change at lockAt rather
 * than staying neutral until a person notices.
 */
function weekState(week: AttendanceWeekSummary): {
  color: string;
  text: (t: Translate, w: AttendanceWeekSummary) => string;
} {
  if (week.missingCount > 0) {
    return {
      color: week.pastDeadline ? 'var(--danger)' : 'var(--warn)',
      text: (t, w) =>
        w.pastDeadline
          ? t('weeks.missingLate', { count: w.missingCount, total: w.classCount })
          : t('weeks.missing', { count: w.missingCount, total: w.classCount }),
    };
  }
  if (week.openCount > 0) {
    return {
      color: 'var(--warn)',
      text: (t, w) => t('weeks.open', { count: w.openCount, total: w.classCount }),
    };
  }
  return {
    color: 'var(--ok)',
    text: (t, w) => t('weeks.done', { total: w.classCount }),
  };
}
