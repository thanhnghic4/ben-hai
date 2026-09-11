import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  SessionType,
  type AcademicYearSummary,
  type ScheduleWeekAction,
  type SessionSchedulePlan,
  type SessionScheduleStray,
} from '@benhai/shared';
import { formatDate } from '../lib/format';
import { useT, type MessageKey, type Translate } from '../lib/i18n';
import {
  fetchYearWeeks,
  previewYearWeeks,
  saveYearWeeks,
  updateSession,
} from '../lib/sessions-api';
import {
  missingReason,
  toSkipList,
  WeekPicker,
  type WeekRow,
} from '../lib/WeekPicker';
import { ui } from '../lib/ui';

/**
 * ════════════════════════════════════════════════════════════════
 *  TUẦN NGHỈ CỦA MỘT NIÊN KHÓA — ADMIN ONLY
 * ════════════════════════════════════════════════════════════════
 *
 * THE BUG THIS EXISTS FOR. Every attendance score is (points earned) / (weeks
 * that counted). A parish break could only be excluded at the instant the
 * session was first created, and nothing anywhere could turn a week off
 * afterwards — so Tết declared a fortnight late kept counting, every child
 * carried an unexplained absence for it, and it went onto the report card.
 *
 * WHY THIS IS NOT THE OLD CALENDAR SCREEN. That screen owned the year's start
 * date, its end date and its weekday as well, which meant the one control an
 * admin actually needs during the year — "tuần này nghỉ" — sat next to three
 * fields that redraw the whole calendar if touched. Those three are settled
 * when the year is created now (see AcademicYearsScreen) and are shown here
 * as facts, not inputs.
 *
 * SO ONE DECISION IS LEFT ON THIS SCREEN, and it is the only one that has to
 * stay open all year: which weeks are off, and why.
 *
 * THREE THINGS IT REFUSES TO DO:
 *
 *  1. START BLANK. It opens on the weeks already off. The save means "these
 *     are ALL the weeks off", so a blank form submitted blank would turn every
 *     break in the year back on.
 *
 *  2. SAVE WHAT IT HAS NOT SHOWN. Every edit marks the preview stale and the
 *     save waits until the server has said what the change would do —
 *     including how many sheets already exist on a week about to be turned
 *     off. Preview and save run the same code on the server, so the
 *     confirmation cannot drift from the deed.
 *
 *  3. TOUCH A CLOSED YEAR. Its register is archived; the list still draws,
 *     and every control on it is dead.
 */
export function YearWeeksScreen({
  year,
}: {
  year: AcademicYearSummary;
}) {
  const t = useT();
  const queryClient = useQueryClient();

  const weeksQuery = useQuery({
    queryKey: ['year-weeks', year.academicYearId],
    queryFn: () => fetchYearWeeks(year.academicYearId),
  });

  /** date → reason. A week is off exactly when it has a key here. */
  const [skips, setSkips] = useState<Record<string, string>>({});
  const [plan, setPlan] = useState<SessionSchedulePlan | null>(null);
  /** true once anything has changed since the last preview. See refusal #2. */
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // The server's plan is the starting point, not an empty form. Re-runs after
  // a save, so the screen never shows an applied plan next to the form that
  // produced it.
  useEffect(() => {
    if (!weeksQuery.data) return;
    loadFrom(weeksQuery.data);
  }, [weeksQuery.data]);

  function loadFrom(next: SessionSchedulePlan) {
    setSkips(
      Object.fromEntries(
        next.weeks.filter((w) => w.skipped).map((w) => [w.date, w.reason ?? '']),
      ),
    );
    setPlan(next);
    setStale(false);
    setConfirming(false);
  }

  const closed = plan?.closedAt != null;

  function change(next: Record<string, string>) {
    setSkips(next);
    setStale(true);
    setConfirming(false);
    setNotice(null);
  }

  async function run(kind: 'preview' | 'apply') {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const dto = { skips: toSkipList(skips) };
      if (kind === 'preview') {
        setPlan(await previewYearWeeks(year.academicYearId, dto));
        setStale(false);
      } else {
        const applied = await saveYearWeeks(year.academicYearId, dto);
        setNotice(
          t('yearWeeks.saved', {
            cancelled: applied.totals.cancel,
            reopened: applied.totals.reopen,
            counted: applied.totals.counted,
          }),
        );
        setConfirming(false);
        // Re-read rather than trusting the response: what the screen shows
        // next must be the calendar as the database now holds it.
        await weeksQuery.refetch();
        /*
          And the year list behind this page, which prints "tính điểm N tuần"
          on the year's own row. Leaving it stale would mean walking back out
          of here to a headline number contradicting the one just saved.
        */
        await queryClient.invalidateQueries({ queryKey: ['academic-years'] });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const weeks = plan?.weeks ?? [];
  /**
   * The live count, recomputed on every tap.
   *
   * It adds the sessions OUTSIDE the weekly pattern that are still held,
   * exactly as the server's `totals.counted` does — a make-up class counts
   * towards a child's score, and a headline number that disagreed with the
   * confirmation dialog would be worse than no headline at all.
   */
  const countedNow =
    weeks.filter((w) => !skips[w.date]).length +
    (plan?.strays.filter((s) => s.sessionType !== SessionType.CANCELLED)
      .length ?? 0);

  const rows: WeekRow[] = weeks.map((week) => ({
    date: week.date,
    index: week.index,
    note: (
      <>
        {!stale && (
          <span style={{ color: actionColor(week.action) }}>
            {t(actionKey(week.action))}
          </span>
        )}
        {week.sheetCount > 0 && (
          <>
            {!stale && ' · '}
            <span
              style={
                week.date in skips
                  ? { color: 'var(--danger)', fontWeight: 600 }
                  : undefined
              }
            >
              {t('yearWeeks.hasSheets', { count: week.sheetCount })}
            </span>
          </>
        )}
      </>
    ),
  }));

  return (
    <>
      {/*
        No back button of its own. This screen is nested inside
        AcademicYearsScreen's <main>, which means its header is up there —
        and back belongs at the top left above the title, the same place
        every other screen keeps it, not below the subtitle down here. The
        parent's AppHeader draws it and points it back at the year list.
      */}
      {weeksQuery.isLoading && <p style={ui.subtle}>{t('common.loading')}</p>}
      {weeksQuery.isError && (
        <div style={ui.error}>
          {weeksQuery.error instanceof Error
            ? weeksQuery.error.message
            : t('yearWeeks.loadFailed')}
        </div>
      )}

      <div style={{ ...ui.banner, ...ui.infoBanner, marginTop: 0 }}>
        <b>{t('yearWeeks.lead')}</b> {t('yearWeeks.leadBody')}
      </div>

      {/* ── the range, as a FACT ──────────────────────────────── */}
      {plan && (
        <section style={ui.card}>
          <b>{plan.academicYearName}</b>
          <div style={ui.subtle}>
            {formatDate(plan.startDate)} → {formatDate(plan.endDate)} ·{' '}
            {t(`weekday.${plan.weekday}` as MessageKey)}
          </div>
          {/*
            Said out loud, because an admin who came here to move the year's
            start date has to be told where that decision lives — and that it
            no longer moves at all.
          */}
          <div style={{ ...ui.banner, ...ui.neutralBanner }}>
            {t('yearWeeks.rangeFixed')}
          </div>
          {closed && (
            <div style={{ ...ui.banner, ...ui.warnBanner }}>
              {t('yearWeeks.closedNotice')}
            </div>
          )}
          {!plan.isCurrentYear && !closed && (
            <div style={{ ...ui.banner, ...ui.neutralBanner }}>
              {t('yearWeeks.notCurrentYear')}
            </div>
          )}
        </section>
      )}

      {/* ── the weeks ─────────────────────────────────────────── */}
      {plan && (
        <section style={{ ...ui.card, padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: 16, paddingBottom: 8 }}>
            <b>{t('yearWeeks.weeksTitle', { count: weeks.length })}</b>
            {/*
              THE NUMBER THIS SCREEN EXISTS FOR, in words, above the list.
              Counted live so it moves the instant a week is turned off — the
              whole point is that turning a week off is visibly the same act
              as changing every child's denominator.
            */}
            <div style={{ ...ui.subtle, marginTop: 4 }}>
              {t('yearWeeks.counted', {
                counted: countedNow,
                off: Object.keys(skips).length,
              })}
            </div>
            {stale && (
              <div style={{ ...ui.banner, ...ui.warnBanner }}>
                {t('yearWeeks.staleNotice')}
              </div>
            )}
          </div>

          <WeekPicker
            weeks={rows}
            skips={skips}
            onChange={change}
            disabled={busy || closed}
          />
        </section>
      )}

      {/* ── saving ────────────────────────────────────────────── */}
      {plan && !closed && (
        <section style={ui.card}>
          {missingReason(skips) && (
            <div style={{ ...ui.banner, ...ui.warnBanner, marginTop: 0 }}>
              {t('yearWeeks.reasonRequired')}
            </div>
          )}

          <button
            style={{ ...ui.secondaryButton, marginTop: 0, width: '100%' }}
            disabled={busy || !stale}
            onClick={() => void run('preview')}
          >
            {busy ? t('common.loading') : t('yearWeeks.preview')}
          </button>

          {!confirming ? (
            <button
              style={ui.button}
              disabled={busy || stale || missingReason(skips)}
              onClick={() => setConfirming(true)}
            >
              {t('yearWeeks.save')}
            </button>
          ) : (
            <div className="rise" style={{ ...ui.card, ...ui.confirmCard }}>
              <b>{t('yearWeeks.confirmTitle')}</b>
              <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
                <li>{t('yearWeeks.confirmCancel', { count: plan.totals.cancel })}</li>
                <li>{t('yearWeeks.confirmReopen', { count: plan.totals.reopen })}</li>
                <li>
                  {t('yearWeeks.confirmOff', {
                    count: plan.weeks.filter((w) => w.skipped).length,
                  })}
                </li>
                <li>
                  <b>{t('yearWeeks.confirmCounted', { count: plan.totals.counted })}</b>
                </li>
              </ul>

              {/*
                The sentence that has to be read before the button is pressed.
                Cancelling a week that classes have already marked does not
                delete their work — it takes it out of the score — and only
                the admin can decide that is what they meant.
              */}
              {plan.weeks.some((w) => w.skipped && w.sheetCount > 0) && (
                <div style={{ ...ui.banner, ...ui.dangerBanner }}>
                  {t('yearWeeks.confirmSheets', {
                    count: plan.weeks
                      .filter((w) => w.skipped)
                      .reduce((sum, w) => sum + w.sheetCount, 0),
                  })}
                </div>
              )}

              <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                <button
                  style={{ ...ui.button, marginTop: 0, width: 'auto' }}
                  disabled={busy}
                  onClick={() => void run('apply')}
                >
                  {busy ? t('common.saving') : t('yearWeeks.confirmGo')}
                </button>
                <button
                  style={ui.secondaryButton}
                  disabled={busy}
                  onClick={() => setConfirming(false)}
                >
                  {t('common.cancel')}
                </button>
              </div>
            </div>
          )}

          {notice && (
            <div className="rise" style={{ ...ui.banner, ...ui.infoBanner }}>
              {notice}
            </div>
          )}
          {error && (
            <div className="rise" style={ui.error}>
              {error}
            </div>
          )}
        </section>
      )}

      {plan && plan.strays.length > 0 && (
        <StraySessions
          strays={plan.strays}
          readOnly={closed}
          onChanged={() => void weeksQuery.refetch()}
          t={t}
        />
      )}
    </>
  );
}

/**
 * ════════════════════════════════════════════════════════════════
 *  THE SESSIONS THAT ARE NOT PART OF THE WEEKLY RHYTHM
 * ════════════════════════════════════════════════════════════════
 *
 * A make-up class on a Saturday, a feast day moved. The year's range
 * describes a weekly pattern and deliberately does not touch these —
 * silently cancelling a session somebody deliberately put outside the pattern
 * would delete a decision — but they DO count towards every child's score, so
 * hiding them would make the "weeks counted" number above a lie.
 *
 * They therefore get the one-session door instead: cancel with a reason, or
 * bring back. Same audit trail, one session at a time.
 */
function StraySessions({
  strays,
  readOnly,
  onChanged,
  t,
}: {
  strays: SessionScheduleStray[];
  readOnly: boolean;
  onChanged: () => void;
  t: Translate;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(stray: SessionScheduleStray, cancel: boolean) {
    setBusy(true);
    setError(null);
    try {
      await updateSession(stray.sessionId, {
        sessionType: cancel ? SessionType.CANCELLED : SessionType.REGULAR,
        title: stray.title,
        cancelReason: cancel ? reason.trim() : null,
      });
      setEditing(null);
      setReason('');
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section style={ui.card}>
      <b>{t('yearWeeks.straysTitle')}</b>
      <p style={{ ...ui.subtle, marginTop: 4 }}>{t('yearWeeks.straysBody')}</p>

      {strays.map((stray) => {
        const cancelled = stray.sessionType === SessionType.CANCELLED;
        return (
          <div
            key={stray.sessionId}
            style={{ padding: '10px 0', borderTop: '1px solid var(--divider)' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <b>{formatDate(stray.date)}</b>
                {stray.title && <span style={ui.subtle}> · {stray.title}</span>}
                <div style={ui.subtle}>
                  {cancelled ? t('yearWeeks.isOff') : t('yearWeeks.isHeld')}
                  {stray.sheetCount > 0 &&
                    ` · ${t('yearWeeks.hasSheets', { count: stray.sheetCount })}`}
                </div>
              </span>
              <button
                style={cancelled ? ui.secondaryButton : ui.dangerButton}
                disabled={busy || readOnly}
                onClick={() =>
                  cancelled
                    ? void save(stray, false)
                    : setEditing(editing === stray.sessionId ? null : stray.sessionId)
                }
              >
                {cancelled ? t('yearWeeks.strayReopen') : t('yearWeeks.strayCancel')}
              </button>
            </div>

            {editing === stray.sessionId && (
              <div className="rise" style={{ marginTop: 8 }}>
                <input
                  style={ui.input}
                  placeholder={t('yearWeeks.reasonPlaceholder')}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
                <button
                  style={{ ...ui.dangerButton, marginTop: 8 }}
                  disabled={busy || reason.trim() === ''}
                  onClick={() => void save(stray, true)}
                >
                  {busy ? t('common.saving') : t('yearWeeks.strayCancelGo')}
                </button>
              </div>
            )}
          </div>
        );
      })}

      {error && <div style={ui.error}>{error}</div>}
    </section>
  );
}

function actionKey(action: ScheduleWeekAction): MessageKey {
  return action === 'CREATE'
    ? 'yearWeeks.actionCreate'
    : action === 'CANCEL'
      ? 'yearWeeks.actionCancel'
      : action === 'REOPEN'
        ? 'yearWeeks.actionReopen'
        : 'yearWeeks.actionKeep';
}

function actionColor(action: ScheduleWeekAction): string {
  return action === 'CREATE'
    ? 'var(--ok)'
    : action === 'CANCEL'
      ? 'var(--danger)'
      : action === 'REOPEN'
        ? 'var(--teal)'
        : 'var(--fg-muted)';
}
