import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { AcademicYearSummary, CreateAcademicYearDto } from '@benhai/shared';
import { AppHeader } from '../lib/AppHeader';
import { formatDate } from '../lib/format';
import { useT, type MessageKey, type Translate } from '../lib/i18n';
import {
  closeAcademicYear,
  createAcademicYear,
  fetchAcademicYears,
  reopenAcademicYear,
  setCurrentAcademicYear,
  updateAcademicYear,
} from '../lib/sessions-api';
import { useNav } from '../lib/nav';
import { ui } from '../lib/ui';
import {
  enumerateWeeks,
  MAX_WEEKS,
  weekdayOf,
} from '../lib/weeks';
import {
  missingReason,
  toSkipList,
  WeekPicker,
  type WeekRow,
} from '../lib/WeekPicker';
import { YearWeeksScreen } from './YearWeeksScreen';

/**
 * ════════════════════════════════════════════════════════════════
 *  NIÊN KHÓA — ADMIN ONLY
 * ════════════════════════════════════════════════════════════════
 *
 * The academic year is the spine of the schema: every class, enrolment,
 * session and score hangs off one.
 *
 * THE YEAR AND ITS WEEKS ARE ONE THING NOW. Creating a year used to be a name
 * and two rough dates; the calendar was drawn afterwards, on a separate
 * screen, in a separate visit. Between the two visits sat a year that looked
 * perfectly healthy in this list and had no Sundays in it — and the way you
 * found out was a Sunday morning on which the whole parish was told there is
 * no session. So the form below states the weeks as part of creating the
 * year, and the two are written in one transaction.
 *
 * WHAT IS FIXED AND WHAT STAYS OPEN — the distinction the whole screen turns
 * on:
 *
 *   TUẦN BẮT ĐẦU và TUẦN KẾT THÚC are stated once and never editable. They
 *   are the shape of the year; moving them after classes have been marking
 *   attendance would add or drop weeks from every child's denominator without
 *   anybody asking for it. Only the NAME can be edited afterwards.
 *
 *   TUẦN NGHỈ can be changed at any time while the year is open, on the
 *   Tuần nghỉ page. Tết is known in June and a flood is not, and a break
 *   declared a fortnight late used to be unfixable.
 *
 * THE ORDER OF WORK THIS SCREEN IS BUILT AROUND:
 *
 *   1. Create the year with its weeks (June, say). Nothing moves — it is not
 *      current.
 *   2. Create its classes and enrolments.
 *   3. Make it current, in September. NOW everything moves.
 *   4. Adjust tuần nghỉ through the year as breaks are declared.
 *   5. Close it when it ends. The register is locked and archived.
 *
 * Steps 1–2 happen weeks before step 3 on purpose. Rolling them together
 * would mean the only way to prepare next September is to put the whole
 * parish on an empty year first.
 *
 * THERE IS NO DELETE, and there will not be one. A year is the parent of
 * every attendance record inside it; closing is what "finished with" means
 * here, and closing is reversible.
 *
 * IT LIVES UNDER QUẢN LÝ, not under Cài đặt where it started. It is not a
 * preference — it is the first of the four registers an academic board sets
 * up in August, and the three that follow (lớp, huynh trưởng, thiếu nhi) all
 * hang off it. Sitting it next to the theme switch said the opposite.
 */
export function AcademicYearsScreen() {
  const t = useT();
  const { go } = useNav();
  const years = useQuery({ queryKey: ['academic-years'], queryFn: fetchAcademicYears });

  const [weeksForId, setWeeksForId] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  /** Which confirmation is open, and for which year. Only ever one at a time. */
  const [asking, setAsking] = useState<{
    kind: 'current' | 'close' | 'reopen';
    academicYearId: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function run(work: () => Promise<unknown>, done?: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await work();
      if (done) setNotice(done);
      await years.refetch();
      setEditing(null);
      setCreating(false);
      setAsking(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  /*
    Looked up by id on every render rather than held as an object: the weeks
    page saves, this list refetches, and a captured copy would go on showing
    the counts the year had before the save.
  */
  const weeksFor = (years.data ?? []).find(
    (y) => y.academicYearId === weeksForId,
  );

  /*
    The header and the tab switch are drawn ONCE, above both views. The weeks
    page is a drawer inside this screen, not a place of its own — so the tab
    bar must not flicker away when it opens, and the way back out is the
    button at the top of the drawer.

    The list is a VALUE, not a nested <Component />. A component declared
    inside a render is a new type on every render, so React would unmount and
    remount it — throwing away the state of the form being typed into every
    time a keystroke re-rendered the parent.
  */
  const yearList = (
    <>
      <div style={{ ...ui.banner, ...ui.infoBanner, marginTop: 0 }}>
        <b>{t('years.lead')}</b> {t('years.leadBody')}
      </div>

      {years.isLoading && <p style={ui.subtle}>{t('common.loading')}</p>}

      {(years.data ?? []).map((year) => {
        const closed = year.closedAt !== null;
        return (
          <section key={year.academicYearId} style={ui.card}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <b style={{ fontSize: 17 }}>{year.name}</b>
                {year.isCurrent && (
                  <span
                    style={{
                      ...ui.statusTag,
                      marginLeft: 8,
                      background: 'var(--accent-bg)',
                      color: 'var(--accent)',
                      borderColor: 'var(--accent-border)',
                    }}
                  >
                    {t('years.current')}
                  </span>
                )}
                {closed && (
                  <span style={{ ...ui.statusTag, marginLeft: 8 }}>
                    {t('years.closed')}
                  </span>
                )}
                <div style={ui.subtle}>
                  {formatDate(year.startDate)} → {formatDate(year.endDate)} ·{' '}
                  {t(`weekday.${year.sessionWeekday}` as MessageKey)}
                </div>
                <div style={ui.subtle}>{countsLine(year, t)}</div>
              </span>
            </div>

            {/*
              A year created through this screen always has its calendar, so
              the "no sessions" warning that used to live here is gone. The
              classes one stays: it is the ordinary state of a year created in
              June, and it is worth saying before the year goes live rather
              than discovering it on a Sunday morning.
            */}
            {!year.isCurrent && !closed && year.classCount === 0 && (
              <div style={{ ...ui.banner, ...ui.warnBanner }}>
                {t('years.noClasses')}
              </div>
            )}
            {closed && (
              <div style={{ ...ui.banner, ...ui.neutralBanner }}>
                {t('years.closedBody', {
                  at: formatDate((year.closedAt as string).slice(0, 10)),
                })}
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
              <button
                style={ui.secondaryButton}
                disabled={busy}
                onClick={() =>
                  setEditing(editing === year.academicYearId ? null : year.academicYearId)
                }
              >
                {t('years.editName')}
              </button>
              <button
                style={ui.secondaryButton}
                disabled={busy}
                onClick={() => setWeeksForId(year.academicYearId)}
              >
                {t('years.weeks')}
              </button>
              {!year.isCurrent && !closed && (
                <button
                  style={ui.secondaryButton}
                  disabled={busy}
                  onClick={() =>
                    setAsking({ kind: 'current', academicYearId: year.academicYearId })
                  }
                >
                  {t('years.makeCurrent')}
                </button>
              )}
              {closed ? (
                <button
                  style={ui.secondaryButton}
                  disabled={busy}
                  onClick={() =>
                    setAsking({ kind: 'reopen', academicYearId: year.academicYearId })
                  }
                >
                  {t('years.reopen')}
                </button>
              ) : (
                <button
                  style={ui.dangerButton}
                  disabled={busy}
                  onClick={() =>
                    setAsking({ kind: 'close', academicYearId: year.academicYearId })
                  }
                >
                  {t('years.close')}
                </button>
              )}
            </div>

            {editing === year.academicYearId && (
              <NameForm
                initial={year.name}
                busy={busy}
                t={t}
                onCancel={() => setEditing(null)}
                onSubmit={(name) =>
                  void run(
                    () => updateAcademicYear(year.academicYearId, { name }),
                    t('years.savedEdit', { year: name }),
                  )
                }
              />
            )}

            {asking?.academicYearId === year.academicYearId && (
              <Confirm
                kind={asking.kind}
                year={year}
                busy={busy}
                t={t}
                onCancel={() => setAsking(null)}
                onGo={(reason) => {
                  if (asking.kind === 'current') {
                    void run(
                      () => setCurrentAcademicYear(year.academicYearId),
                      t('years.switched', { year: year.name }),
                    );
                  } else if (asking.kind === 'close') {
                    void run(
                      () => closeAcademicYear(year.academicYearId),
                      t('years.closedDone', { year: year.name }),
                    );
                  } else {
                    void run(
                      () => reopenAcademicYear(year.academicYearId, { reason }),
                      t('years.reopened', { year: year.name }),
                    );
                  }
                }}
              />
            )}
          </section>
        );
      })}

      {creating ? (
        <NewYearForm
          busy={busy}
          t={t}
          onCancel={() => setCreating(false)}
          onSubmit={(dto) =>
            void run(
              () => createAcademicYear(dto),
              t('years.created', {
                year: dto.name,
                weeks: enumerateWeeks(dto.startDate, dto.endDate).length,
              }),
            )
          }
        />
      ) : (
        <section style={ui.card}>
          <button
            style={{ ...ui.button, marginTop: 0 }}
            disabled={busy}
            onClick={() => setCreating(true)}
          >
            {t('years.add')}
          </button>
        </section>
      )}

      {(notice || error) && (
        <section style={ui.card}>
          {notice && (
            <div className="rise" style={{ ...ui.banner, ...ui.infoBanner, marginTop: 0 }}>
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
    </>
  );

  return (
    <main className="page">
      <AppHeader
        title={t('manage.yearsTitle')}
        subtitle={
          weeksFor
            ? t('manage.yearsWeeksSubtitle', { year: weeksFor.name })
            : t('manage.yearsSubtitle')
        }
        /*
          ONE BACK BUTTON, IN ONE PLACE, AT BOTH LEVELS. The weeks page is
          nested inside this screen rather than being a route of its own, so
          it has no header to put a back button in — it used to draw its own,
          below the title, which made it the only screen in the app where
          back was not the first thing at the top left. It goes here instead,
          and this header decides which level it returns to.
        */
        back={
          weeksFor
            ? {
                label: t('yearWeeks.backToYears'),
                onClick: () => setWeeksForId(null),
              }
            : { label: t('manage.backToList'), onClick: () => go({ name: 'manage' }) }
        }
      />

      {weeksForId && weeksFor ? (
        <YearWeeksScreen year={weeksFor} />
      ) : (
        yearList
      )}
    </main>
  );
}

/**
 * ════════════════════════════════════════════════════════════════
 *  CREATING A YEAR — THE WHOLE CALENDAR, BEFORE PRESSING THE BUTTON
 * ════════════════════════════════════════════════════════════════
 *
 * The two dates are TUẦN BẮT ĐẦU and TUẦN KẾT THÚC: real dates of real weeks,
 * not a rough "September to June". They must fall on the same weekday, and
 * the weekday itself is not a field — it is whatever the start date lands on.
 * A form offering both "tuần bắt đầu 06/09" and "học vào thứ Bảy" is a form
 * with two ways to say the same thing and one of them wrong.
 *
 * THE WEEKS APPEAR AS SOON AS BOTH DATES ARE VALID, computed on the phone (see
 * lib/weeks.ts), so the admin sees the forty Sundays their range produces and
 * can tick Tết off inside them before the year exists. The server recomputes
 * all of it — nothing here is sent as a fact — but a year created blind and
 * corrected afterwards is exactly the two-visit workflow this replaces.
 *
 * NEITHER DATE CAN BE CHANGED AFTERWARDS, so the form says so where the
 * decision is being made rather than in an error message later.
 */
function NewYearForm({
  busy,
  t,
  onSubmit,
  onCancel,
}: {
  busy: boolean;
  t: Translate;
  onSubmit: (dto: CreateAcademicYearDto) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [skips, setSkips] = useState<Record<string, string>>({});

  const sameWeekday =
    startDate !== '' && endDate !== '' && weekdayOf(startDate) === weekdayOf(endDate);
  const orderOk = startDate !== '' && endDate !== '' && startDate <= endDate;

  const dates = useMemo(
    () => (orderOk && sameWeekday ? enumerateWeeks(startDate, endDate) : []),
    [orderOk, sameWeekday, startDate, endDate],
  );

  /*
    A week that leaves the range must not stay ticked off. Without this, moving
    the end date in and out again would submit a skip for a date the year no
    longer contains — which the server rejects, on a screen where the reason
    would be invisible.
  */
  const liveSkips = useMemo(() => {
    const inRange = new Set(dates);
    return Object.fromEntries(
      Object.entries(skips).filter(([date]) => inRange.has(date)),
    );
  }, [skips, dates]);

  const rows: WeekRow[] = dates.map((date, i) => ({ date, index: i + 1 }));
  const tooLong = dates.length > MAX_WEEKS;
  const ready =
    name.trim().length >= 4 &&
    orderOk &&
    sameWeekday &&
    dates.length > 0 &&
    !tooLong &&
    !missingReason(liveSkips);

  return (
    <>
      <section style={ui.card}>
        <b>{t('years.addTitle')}</b>

        <label style={ui.label}>{t('years.name')}</label>
        <input
          style={ui.input}
          placeholder={t('years.namePlaceholder')}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />

        <label style={ui.label}>{t('years.start')}</label>
        <input
          type="date"
          style={ui.input}
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
        />
        {startDate !== '' && (
          <div style={ui.subtle}>
            {t('years.weekdayIs', {
              weekday: t(`weekday.${weekdayOf(startDate)}` as MessageKey),
            })}
          </div>
        )}

        <label style={ui.label}>{t('years.end')}</label>
        <input
          type="date"
          style={ui.input}
          value={endDate}
          onChange={(e) => setEndDate(e.target.value)}
        />

        {startDate !== '' && endDate !== '' && !orderOk && (
          <div style={ui.error}>{t('years.badRange')}</div>
        )}
        {orderOk && !sameWeekday && (
          <div style={ui.error}>{t('years.badWeekday')}</div>
        )}
        {tooLong && (
          <div style={ui.error}>
            {t('years.tooManyWeeks', { count: dates.length, max: MAX_WEEKS })}
          </div>
        )}

        <div style={{ ...ui.banner, ...ui.neutralBanner }}>
          {t('years.datesFixed')}
        </div>
      </section>

      {dates.length > 0 && !tooLong && (
        <section style={{ ...ui.card, padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: 16, paddingBottom: 8 }}>
            <b>{t('yearWeeks.weeksTitle', { count: dates.length })}</b>
            <div style={{ ...ui.subtle, marginTop: 4 }}>
              {t('yearWeeks.counted', {
                counted: dates.length - Object.keys(liveSkips).length,
                off: Object.keys(liveSkips).length,
              })}
            </div>
            <div style={{ ...ui.subtle, marginTop: 4 }}>{t('years.skipsHint')}</div>
          </div>
          <WeekPicker
            weeks={rows}
            skips={liveSkips}
            onChange={setSkips}
            disabled={busy}
          />
        </section>
      )}

      <section style={ui.card}>
        {missingReason(liveSkips) && (
          <div style={{ ...ui.banner, ...ui.warnBanner, marginTop: 0 }}>
            {t('yearWeeks.reasonRequired')}
          </div>
        )}
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            style={{ ...ui.button, marginTop: 0, width: 'auto' }}
            disabled={busy || !ready}
            onClick={() =>
              onSubmit({
                name: name.trim(),
                startDate,
                endDate,
                skips: toSkipList(liveSkips),
              })
            }
          >
            {busy ? t('common.saving') : t('years.addGo')}
          </button>
          <button style={ui.secondaryButton} disabled={busy} onClick={onCancel}>
            {t('common.cancel')}
          </button>
        </div>
      </section>
    </>
  );
}

/**
 * Editing a year is editing its NAME. The dates are not here because they
 * cannot be changed — see the screen comment — and a disabled date field
 * would only invite the question every time the form is opened.
 */
function NameForm({
  initial,
  busy,
  t,
  onSubmit,
  onCancel,
}: {
  initial: string;
  busy: boolean;
  t: Translate;
  onSubmit: (name: string) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial);

  return (
    <div className="rise" style={{ marginTop: 12 }}>
      <label style={{ ...ui.label, marginTop: 0 }}>{t('years.name')}</label>
      <input
        style={ui.input}
        placeholder={t('years.namePlaceholder')}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <button
          style={{ ...ui.button, marginTop: 0, width: 'auto' }}
          disabled={busy || name.trim().length < 4}
          onClick={() => onSubmit(name.trim())}
        >
          {busy ? t('common.saving') : t('years.save')}
        </button>
        <button style={ui.secondaryButton} disabled={busy} onClick={onCancel}>
          {t('common.cancel')}
        </button>
      </div>
    </div>
  );
}

/**
 * ════════════════════════════════════════════════════════════════
 *  THE THREE QUESTIONS WORTH ASKING TWICE
 * ════════════════════════════════════════════════════════════════
 *
 * SWITCHING is the single biggest write in the app: every screen resolves
 * "this year" per request, so one tap moves the class list, the sheets, the
 * roster, the scores and what a huynh trưởng may see, for everybody, at once.
 *
 * CLOSING locks every sheet in the year and stops all attendance writing —
 * including the admin override, which is the door people reach for when
 * something needs fixing. It is the most final thing on this screen.
 *
 * REOPENING takes a reason, and the reason goes into the audit trail. That is
 * what keeps "we reopened last year" a sentence somebody had to write.
 */
function Confirm({
  kind,
  year,
  busy,
  t,
  onGo,
  onCancel,
}: {
  kind: 'current' | 'close' | 'reopen';
  year: AcademicYearSummary;
  busy: boolean;
  t: Translate;
  onGo: (reason: string) => void;
  onCancel: () => void;
}) {
  const [reason, setReason] = useState('');
  const ready = kind !== 'reopen' || reason.trim() !== '';

  return (
    <div className="rise" style={{ ...ui.card, ...ui.confirmCard }}>
      <b>{t(`years.${kind}ConfirmTitle` as MessageKey, { year: year.name })}</b>
      <p style={{ margin: '8px 0 0' }}>
        {t(`years.${kind}ConfirmBody` as MessageKey)}
      </p>

      {kind === 'current' && year.classCount === 0 && (
        <div style={{ ...ui.banner, ...ui.dangerBanner }}>
          {t('years.confirmEmpty')}
        </div>
      )}
      {kind === 'close' && year.isCurrent && (
        <div style={{ ...ui.banner, ...ui.dangerBanner }}>
          {t('years.closeConfirmCurrent')}
        </div>
      )}

      {kind === 'reopen' && (
        <input
          style={{ ...ui.input, marginTop: 12 }}
          placeholder={t('years.reopenReason')}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      )}

      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <button
          style={{
            ...(kind === 'close' ? ui.dangerButton : ui.button),
            marginTop: 0,
            width: 'auto',
          }}
          disabled={busy || !ready}
          onClick={() => onGo(reason.trim())}
        >
          {busy ? t('common.saving') : t(`years.${kind}ConfirmGo` as MessageKey)}
        </button>
        <button style={ui.secondaryButton} disabled={busy} onClick={onCancel}>
          {t('common.cancel')}
        </button>
      </div>
    </div>
  );
}

/**
 * What is actually IN the year, on one line.
 *
 * `countedWeeks` leads, because it is the denominator of every attendance
 * score in the year — the number the whole weeks page exists to get right —
 * and it comes from the server rather than being subtracted here.
 */
function countsLine(year: AcademicYearSummary, t: Translate): string {
  return [
    t('years.counted', { count: year.countedWeeks }),
    t('years.cancelled', { count: year.cancelledCount }),
    t('years.classes', { count: year.classCount }),
  ].join(' · ');
}
