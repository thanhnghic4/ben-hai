import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  UserRole,
  type DivisionSummary,
  type ManagedClass,
  type ManagedClassList,
} from '@benhai/shared';
import { AppHeader } from '../lib/AppHeader';
import { useT, type Translate } from '../lib/i18n';
import { useNav } from '../lib/nav';
import {
  createClass,
  deleteClass,
  fetchManagedClasses,
  updateClass,
} from '../lib/classes-api';
import { fetchAcademicYears } from '../lib/sessions-api';
import { ui } from '../lib/ui';

/**
 * ════════════════════════════════════════════════════════════════
 *  LỚP HỌC — THE STEP THAT HAD NO SCREEN
 * ════════════════════════════════════════════════════════════════
 *
 * A class belongs to exactly ONE niên khóa, so every September needs a new
 * set of them — and until now the only thing in the world that could create
 * one was the development seed script. A parish could create next year, draw
 * its weeks and enrol its children, and had nowhere to put any of them.
 *
 * WHAT THIS SCREEN IS FOR, in the order the work happens in August:
 *
 *   1. Pick the year being set up — usually NEXT year, not the running one.
 *   2. Add the classes, filed under their ngành.
 *   3. Read down the list for the ones with nobody on them. "Lớp nào chưa có
 *      huynh trưởng" is the question this list exists to answer, so the
 *      answer is on every row rather than one tap in.
 *
 * TWO THINGS IT WILL NOT DO:
 *
 *   IT WILL NOT MOVE A CLASS BETWEEN YEARS. That would carry its enrolments,
 *   its sheets and its scores into a year they did not happen in. A class in
 *   the wrong year is created again in the right one.
 *
 *   IT WILL NOT DELETE A CLASS THAT HOLDS ANYTHING. The button appears only
 *   for a row nothing has ever hung off — the one typed by mistake five
 *   minutes ago. Everything else is the parish register, and the server
 *   refuses it there too, because the flag this screen was drawn with was
 *   true when the page loaded.
 */
export function ClassesManageScreen() {
  const t = useT();
  const queryClient = useQueryClient();
  const { go, role } = useNav();
  /*
    MANAGER READS THIS LIST AND CANNOT CHANGE IT. Knowing which class has no
    huynh trưởng in August is academic-board work; deciding what classes exist
    is the same kind of act as creating the year they hang off, and the
    permission table says ADMIN. The server refuses either way — hiding the
    buttons only keeps the screen from offering a 403.
  */
  const mayEdit = role === UserRole.ADMIN;
  const [yearId, setYearId] = useState<string | null>(null);

  /*
    The year picker matters here more than almost anywhere: classes for
    September are built in August, BEFORE that year becomes current. A screen
    that only ever showed the running year would make the one job this
    feature exists for impossible.
  */
  const years = useQuery({
    queryKey: ['academic-years'],
    queryFn: fetchAcademicYears,
  });

  const list = useQuery({
    queryKey: ['managed-classes', yearId],
    queryFn: () => fetchManagedClasses(yearId),
  });

  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function run(work: () => Promise<unknown>, done: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await work();
      setNotice(done);
      await list.refetch();
      /*
        The year list prints "2 lớp" on its own row, and the Sunday class
        picker is built from the same table. Adding a class and then walking
        to either of them must not show the count from before.
      */
      await queryClient.invalidateQueries({ queryKey: ['academic-years'] });
      await queryClient.invalidateQueries({ queryKey: ['classes'] });
      setCreating(false);
      setEditing(null);
      setRemoving(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const data = list.data;
  const closed = data?.closedAt != null;
  const needsYearPicker = (years.data?.length ?? 0) > 1;
  const showsYearBanner = closed || (data != null && !data.isCurrentYear);

  return (
    <main className="page">
      <AppHeader
        title={t('manage.classesTitle')}
        subtitle={
          data
            ? t('manage.classesSubtitle', {
                year: data.academicYearName,
                count: data.classes.length,
              })
            : t('common.loading')
        }
        back={{ label: t('manage.backToList'), onClick: () => go({ name: 'manage' }) }}
      />

      {list.isError && (
        <div style={ui.error}>
          {list.error instanceof Error ? list.error.message : t('manage.loadFailed')}
        </div>
      )}

      {/*
        The card is drawn only when it has something to say. With one academic
        year, a running year and nothing closed, the picker and both banners
        are empty — and an empty card between the tab switch and the class
        list reads as a section that failed to load.
      */}
      {(needsYearPicker || showsYearBanner) && (
      <section style={ui.card}>
        {needsYearPicker && (
          <>
            <label style={{ ...ui.label, marginTop: 0 }} htmlFor="classes-year">
              {t('manage.year')}
            </label>
            <select
              id="classes-year"
              style={ui.input}
              value={data?.academicYearId ?? ''}
              onChange={(e) => setYearId(e.target.value)}
            >
              {(years.data ?? []).map((y) => (
                <option key={y.academicYearId} value={y.academicYearId}>
                  {y.isCurrent ? t('weeks.yearCurrent', { year: y.name }) : y.name}
                </option>
              ))}
            </select>
          </>
        )}

        {/*
          Setting up next September is the NORMAL use of this screen, so the
          banner is neutral information rather than a warning — but it is said
          out loud, because adding a class to the wrong year is invisible
          afterwards and unfixable except by making it again.
        */}
        {data && !data.isCurrentYear && !closed && (
          <div style={{ ...ui.banner, ...ui.neutralBanner }}>
            {t('manage.notCurrentYear')}
          </div>
        )}
        {closed && (
          <div style={{ ...ui.banner, ...ui.warnBanner }}>
            {t('manage.yearClosed')}
          </div>
        )}
      </section>
      )}

      {list.isLoading && <p style={ui.subtle}>{t('common.loading')}</p>}

      {data && data.classes.length === 0 && !list.isLoading && (
        <section style={ui.card}>
          <b>{t('manage.emptyTitle')}</b>
          <p style={{ ...ui.subtle, marginTop: 4 }}>{t('manage.emptyBody')}</p>
        </section>
      )}

      {data &&
        groupByDivision(data).map(([division, classes]) => (
          <section key={division.divisionId} style={ui.card}>
            <b>{division.name}</b>
            {classes.map((row) => (
              <div
                key={row.classGroupId}
                style={{ padding: '10px 0', borderTop: '1px solid var(--divider)' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <b>{row.name}</b>
                    <div style={ui.subtle}>
                      {t('manage.studentCount', { count: row.studentCount })}
                    </div>
                    {/*
                      THE LINE THIS LIST EXISTS FOR. A class with nobody on it
                      cannot take attendance at all, and in August that is the
                      one thing worth scanning the page for — so it is red and
                      it is on the row, not behind a tap.
                    */}
                    {row.catechistCount === 0 ? (
                      <div style={{ ...ui.subtle, color: 'var(--danger)', fontWeight: 600 }}>
                        {t('manage.noCatechist')}
                      </div>
                    ) : (
                      <div style={ui.subtle}>{row.catechistNames.join(' · ')}</div>
                    )}
                  </span>

                  {!closed && mayEdit && (
                    <button
                      style={ui.secondaryButton}
                      disabled={busy}
                      onClick={() =>
                        setEditing(editing === row.classGroupId ? null : row.classGroupId)
                      }
                    >
                      {t('manage.edit')}
                    </button>
                  )}
                </div>

                {editing === row.classGroupId && (
                  <ClassForm
                    divisions={data.divisions}
                    initial={row}
                    busy={busy}
                    t={t}
                    onCancel={() => setEditing(null)}
                    onSubmit={(values) =>
                      void run(
                        () => updateClass(row.classGroupId, values),
                        t('manage.saved', { name: values.name }),
                      )
                    }
                    /*
                      Removing is offered inside the edit panel and only for a
                      row nothing has ever hung off. Putting it on the row
                      itself would place a destructive button next to
                      thirty classes that must never be destroyed.
                    */
                    onRemove={
                      row.deletable ? () => setRemoving(row.classGroupId) : undefined
                    }
                  />
                )}

                {removing === row.classGroupId && (
                  <div className="rise" style={{ ...ui.card, ...ui.confirmCard }}>
                    <b>{t('manage.removeTitle', { name: row.name })}</b>
                    <p style={{ margin: '8px 0 0' }}>{t('manage.removeBody')}</p>
                    <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                      <button
                        style={{ ...ui.dangerButton, marginTop: 0 }}
                        disabled={busy}
                        onClick={() =>
                          void run(
                            () => deleteClass(row.classGroupId),
                            t('manage.removed', { name: row.name }),
                          )
                        }
                      >
                        {busy ? t('common.saving') : t('manage.removeGo')}
                      </button>
                      <button
                        style={ui.secondaryButton}
                        disabled={busy}
                        onClick={() => setRemoving(null)}
                      >
                        {t('common.cancel')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </section>
        ))}

      {data && !closed && mayEdit && (
        <section style={ui.card}>
          {creating ? (
            <ClassForm
              divisions={data.divisions}
              busy={busy}
              t={t}
              onCancel={() => setCreating(false)}
              onSubmit={(values) =>
                void run(
                  () =>
                    createClass({
                      academicYearId: data.academicYearId,
                      ...values,
                    }),
                  t('manage.created', {
                    name: values.name,
                    year: data.academicYearName,
                  }),
                )
              }
            />
          ) : (
            <button
              style={{ ...ui.button, marginTop: 0 }}
              disabled={busy || data.divisions.length === 0}
              onClick={() => setCreating(true)}
            >
              {t('manage.add')}
            </button>
          )}

          {data.divisions.length === 0 && (
            <div style={{ ...ui.banner, ...ui.warnBanner }}>
              {t('manage.noDivisions')}
            </div>
          )}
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
    </main>
  );
}

/**
 * The same two fields for creating and for editing.
 *
 * One component rather than two so the rules cannot drift: the ngành is
 * required in both, and the name is what the unique index is on.
 *
 * THE YEAR IS NOT A FIELD. On create it comes from the picker at the top of
 * the screen; on edit it does not exist at all, because a class cannot move
 * between years — see the screen comment.
 */
function ClassForm({
  divisions,
  initial,
  busy,
  t,
  onSubmit,
  onCancel,
  onRemove,
}: {
  divisions: DivisionSummary[];
  initial?: ManagedClass;
  busy: boolean;
  t: Translate;
  onSubmit: (values: { divisionId: string; name: string }) => void;
  onCancel: () => void;
  /** Only passed for a class nothing has ever hung off. */
  onRemove?: () => void;
}) {
  const [divisionId, setDivisionId] = useState(
    initial?.divisionId ?? divisions[0]?.divisionId ?? '',
  );
  const [name, setName] = useState(initial?.name ?? '');
  const ready = divisionId !== '' && name.trim() !== '';

  return (
    <div className="rise" style={{ marginTop: initial ? 12 : 0 }}>
      <label style={{ ...ui.label, marginTop: 0 }}>{t('manage.division')}</label>
      <select
        style={ui.input}
        value={divisionId}
        onChange={(e) => setDivisionId(e.target.value)}
      >
        {divisions.map((d) => (
          <option key={d.divisionId} value={d.divisionId}>
            {d.name}
          </option>
        ))}
      </select>

      <label style={ui.label}>{t('manage.className')}</label>
      <input
        style={ui.input}
        placeholder={t('manage.classNamePlaceholder')}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />

      <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
        <button
          style={{ ...ui.button, marginTop: 0, width: 'auto' }}
          disabled={busy || !ready}
          onClick={() => onSubmit({ divisionId, name: name.trim() })}
        >
          {busy ? t('common.saving') : t('manage.save')}
        </button>
        <button style={ui.secondaryButton} disabled={busy} onClick={onCancel}>
          {t('common.cancel')}
        </button>
        {onRemove && (
          <button style={ui.dangerButton} disabled={busy} onClick={onRemove}>
            {t('manage.remove')}
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Classes under their ngành, in the order the server sent them.
 *
 * A ngành with no classes is LEFT OUT rather than drawn empty: on a fresh
 * year that would be five empty headings above the one button worth pressing.
 * The dropdown in the form still offers every ngành, so nothing is
 * unreachable — it simply is not a heading until it holds something.
 */
function groupByDivision(
  data: ManagedClassList,
): [DivisionSummary, ManagedClass[]][] {
  return data.divisions
    .map(
      (d) =>
        [d, data.classes.filter((c) => c.divisionId === d.divisionId)] as [
          DivisionSummary,
          ManagedClass[],
        ],
    )
    .filter(([, classes]) => classes.length > 0);
}
