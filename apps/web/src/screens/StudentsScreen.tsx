import { useEffect, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  createStudentSchema,
  Gender,
  PersonStatus,
  UserRole,
  type CreateStudentDto,
  type MyClassSummary,
} from '@benhai/shared';
import {
  assignStudents,
  createStudent,
  fetchClasses,
  fetchStudents,
} from '../lib/students-api';
import { ArrowLeftIcon, ForwardArrow } from '../lib/icons';
import { AppHeader } from '../lib/AppHeader';
import { Avatar } from '../lib/Avatar';
import { useNav } from '../lib/nav';
import { useT, type Translate } from '../lib/i18n';
import { ui } from '../lib/ui';

/**
 * ════════════════════════════════════════════════════════════════
 *  WHO AM I LOOKING FOR?
 * ════════════════════════════════════════════════════════════════
 *
 * Three states, and they are held in the ROUTE rather than in this
 * component's state, so that opening a child and pressing back returns to the
 * same class on the same page instead of dumping the user at the top.
 *
 *  - 'picker'  the class list. A catechist sees their own classes; the
 *              academic board sees all thirty.
 *  - 'class'   one class's roster.
 *  - 'all'     every child in the parish, paged and searchable. Reaching this
 *              at all requires a role the server accepts — a catechist who
 *              asks for it simply receives their own classes back, because
 *              the filtering happens in SQL and not in this file.
 */
export type StudentScope =
  | { kind: 'picker' }
  | { kind: 'all' }
  | { kind: 'class'; classGroupId: string; className: string };

const PAGE_SIZE = 50;

export function StudentsScreen({
  scope,
  onScope,
  onOpenStudent,
}: {
  scope: StudentScope;
  onScope: (scope: StudentScope) => void;
  onOpenStudent: (personId: string) => void;
}) {
  const t = useT();
  const { go, role } = useNav();
  /*
    Back to Quản lý is drawn only for the two tiers that CAME from it. A
    huynh trưởng reaches this roster straight off the navigation bar — it is
    the only register they have — and a back button leading to a hub of three
    403s would be worse than no back button.
  */
  const managing = role === UserRole.ADMIN || role === UserRole.MANAGER;
  const classes = useQuery({ queryKey: ['classes'], queryFn: fetchClasses });

  /**
   * A catechist with exactly one class should not have to tap through a list
   * of one. Guarded on `kind === 'picker'` so it fires once and never fights
   * the user who deliberately navigated back to the picker — there is
   * nothing to go back to when there is only one class anyway.
   */
  useEffect(() => {
    if (scope.kind !== 'picker') return;
    const only = classes.data?.length === 1 ? classes.data[0] : null;
    if (only) {
      onScope({
        kind: 'class',
        classGroupId: only.classGroupId,
        className: only.name,
      });
    }
  }, [classes.data, scope.kind, onScope]);

  if (scope.kind === 'picker') {
    return (
      <main className="page">
        <AppHeader
          title={managing ? t('manage.students') : t('students.title')}
          subtitle={t('students.pickClass')}
          back={
            managing
              ? { label: t('manage.backToList'), onClick: () => go({ name: 'manage' }) }
              : undefined
          }
        />

        <section style={ui.card}>
          <b>{t('students.visibleClasses')}</b>
          {classes.isLoading && <p style={ui.subtle}>{t('common.loading')}</p>}
          {classes.isError && (
            <div style={ui.error}>{t('students.loadClassesFailed')}</div>
          )}
          {classes.isSuccess && classes.data.length === 0 && (
            <p style={ui.subtle}>{t('classes.noAssignment')}</p>
          )}
          {classes.data?.map((c) => (
            <button
              key={c.classGroupId}
              style={ui.row}
              onClick={() =>
                onScope({
                  kind: 'class',
                  classGroupId: c.classGroupId,
                  className: c.name,
                })
              }
            >
              <Avatar name={c.name} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <b style={{ fontSize: 15.5 }}>{c.name}</b>
                {c.isPrimary && (
                  <span style={{ ...ui.subtle, marginLeft: 8 }}>
                    · {t('students.homeroom')}
                  </span>
                )}
                <div style={ui.subtle}>
                  {c.divisionName} ·{' '}
                  {t('classes.studentCount', { count: c.studentCount })}
                </div>
              </span>
              <span style={{ color: 'var(--fg-disabled)', display: 'inline-flex' }}>
                <ForwardArrow size={16} />
              </span>
            </button>
          ))}
        </section>

        {/*
          Offered to everyone. A catechist who taps it gets their own classes
          back — the server answers "all students" with "all the students you
          may see", so there is no permission being tested here and nothing
          to hide from someone who cannot use it.
        */}
        {(classes.data?.length ?? 0) > 1 && (
          <button style={ui.button} onClick={() => onScope({ kind: 'all' })}>
            {t('students.searchAllClasses')}
          </button>
        )}
      </main>
    );
  }

  return (
    <StudentList
      scope={scope}
      onScope={onScope}
      onOpenStudent={onOpenStudent}
      canReturnToPicker={(classes.data?.length ?? 0) > 1}
    />
  );
}

function StudentList({
  scope,
  onScope,
  onOpenStudent,
  canReturnToPicker,
}: {
  scope: Exclude<StudentScope, { kind: 'picker' }>;
  onScope: (scope: StudentScope) => void;
  onOpenStudent: (personId: string) => void;
  canReturnToPicker: boolean;
}) {
  const t = useT();
  const { go, role } = useNav();
  // Same rule as the picker above: only the two tiers that came in through
  // Quản lý get a back button to it.
  const managing = role === UserRole.ADMIN || role === UserRole.MANAGER;
  const classGroupId = scope.kind === 'class' ? scope.classGroupId : null;

  /**
   * `term` is what is being typed; `search` is what has been ASKED FOR.
   *
   * They are separate because the database is allowed to fall asleep
   * (README decision #10): searching on every keystroke would fire a dozen
   * queries at a cold Postgres for one name. The search runs when the form
   * is submitted, which on a phone is the "Tìm" key on the keyboard.
   */
  const [term, setTerm] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  /**
   * ════════════════════════════════════════════════════════════════
   *  XẾP LỚP, WITHOUT A SECOND SCREEN
   * ════════════════════════════════════════════════════════════════
   *
   * `picking` turns every row from "open this child" into "tick this child".
   * A mode rather than a permanent checkbox column, because this list is read
   * a hundred times for every once it is used to sort classes — and a column
   * of tick-boxes down the side of the roster is a column of mis-taps on a
   * phone held one-handed.
   *
   * The selection is kept ACROSS PAGES and across a search. Xếp lớp for a
   * division means finding twelve children who are not next to each other,
   * and a selection that emptied itself on the way to page two would make
   * that impossible.
   */
  const [picking, setPicking] = useState(false);
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [adding, setAdding] = useState(false);
  /** ANY | UNASSIGNED — "ai chưa có lớp" is where xếp lớp starts. */
  const [assignment, setAssignment] = useState<'ANY' | 'UNASSIGNED'>('ANY');

  const students = useQuery({
    queryKey: ['students', classGroupId, search, page, assignment],
    queryFn: () =>
      fetchStudents({
        classGroupId,
        q: search,
        page,
        pageSize: PAGE_SIZE,
        assignment,
      }),
    placeholderData: (previous) => previous,
  });

  const selectedIds = Object.keys(selected);

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    setPage(1);
    setSearch(term.trim());
  }

  const data = students.data;
  const from = data && data.total > 0 ? (data.page - 1) * data.pageSize + 1 : 0;
  const to = data ? Math.min(data.page * data.pageSize, data.total) : 0;

  return (
    <main className="page">
      <AppHeader
        title={scope.kind === 'class' ? scope.className : t('students.allTitle')}
        /*
          ONE STEP BACK, whichever step that is. With more than one class to
          choose from, back is the picker this roster was chosen on. With
          exactly one, the picker was skipped on the way in — see the effect
          above — so back skips it on the way out too and lands on Quản lý,
          which is where a manager with one class actually came from.

          A huynh trưởng in their only class gets no back at all: home is on
          the navigation bar permanently, and a back button that duplicates a
          permanent control is a button that teaches people back means
          "home" — which it does not, one screen further in.
        */
        back={
          canReturnToPicker
            ? {
                label: t('students.pickAnother'),
                onClick: () => onScope({ kind: 'picker' }),
              }
            : managing
              ? {
                  label: t('manage.backToList'),
                  onClick: () => go({ name: 'manage' }),
                }
              : undefined
        }
        subtitle={
          <>
            {students.isLoading && t('common.loading')}
            {data && (
              <>
                {data.total === 0
                  ? t('students.noMatch')
                  : t('students.range', { from, to, total: data.total })}
              </>
            )}
          </>
        }
      />

      <form onSubmit={submitSearch} style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <input
          style={{ ...ui.input, flex: 1 }}
          value={term}
          placeholder={t('students.searchPlaceholder')}
          enterKeyHint="search"
          autoCapitalize="none"
          autoCorrect="off"
          onChange={(e) => setTerm(e.target.value)}
        />
        <button style={{ ...ui.secondaryButton, flexShrink: 0 }} type="submit">
          {t('common.search')}
        </button>
      </form>
      {search && (
        <div style={{ ...ui.subtle, marginTop: 6 }}>
          {t('students.filteringBy', { term: search })} ·{' '}
          <button
            style={ui.linkButton}
            onClick={() => {
              setTerm('');
              setSearch('');
              setPage(1);
            }}
          >
            {t('students.clearFilter')}
          </button>
        </div>
      )}

      {/*
        ADMIN ONLY, and the flag comes from the SERVER (canManageRoster on the
        payload) rather than from a role string this file decided to read. The
        same question answered in two places is a question whose second answer
        nobody tests — and the API refuses everybody else regardless.
      */}
      {data?.canManageRoster && (
        <RosterToolbar
          scope={scope}
          picking={picking}
          selectedCount={selectedIds.length}
          assignment={assignment}
          adding={adding}
          t={t}
          onAdd={() => setAdding((a) => !a)}
          onPick={() => {
            setPicking((on) => !on);
            if (picking) setSelected({});
          }}
          onAssignment={(next) => {
            setAssignment(next);
            setPage(1);
          }}
          onClear={() => setSelected({})}
        />
      )}

      {adding && data?.canManageRoster && (
        <AddStudentForm
          defaultClassGroupId={classGroupId}
          t={t}
          onCancel={() => setAdding(false)}
          onDone={() => {
            setAdding(false);
            void students.refetch();
          }}
        />
      )}

      {picking && selectedIds.length > 0 && (
        <AssignPanel
          names={Object.values(selected)}
          studentIds={selectedIds}
          t={t}
          onDone={() => {
            setSelected({});
            setPicking(false);
            void students.refetch();
          }}
        />
      )}

      {students.isError && (
        <div style={ui.error}>{t('students.loadFailed')}</div>
      )}

      <section style={{ ...ui.card, padding: 0, overflow: 'hidden' }}>
        {data?.items.map((s) => {
          const ticked = s.personId in selected;
          return (
            <button
              key={s.personId}
              style={{
                ...ui.row,
                ...(ticked ? { background: 'var(--accent-bg)' } : null),
              }}
              /*
                One row, two meanings, decided by the mode. In picking mode a
                tap NEVER navigates — walking into a profile halfway through
                selecting twelve children loses the eleven already ticked.
              */
              onClick={() =>
                picking
                  ? setSelected((prev) => {
                      const next = { ...prev };
                      if (ticked) delete next[s.personId];
                      else next[s.personId] = s.fullName;
                      return next;
                    })
                  : onOpenStudent(s.personId)
              }
            >
              {picking && (
                <span
                  aria-hidden
                  style={{
                    flexShrink: 0,
                    width: 22,
                    height: 22,
                    borderRadius: 6,
                    border: `2px solid ${ticked ? 'var(--accent)' : 'var(--border-strong)'}`,
                    background: ticked ? 'var(--accent)' : 'transparent',
                    color: 'var(--primary-fg)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 15,
                    fontWeight: 900,
                  }}
                >
                  {ticked ? '✓' : ''}
                </span>
              )}
              {/*
                No avatar while PICKING. The tick box is the marker in that
                mode — two round-ish things at the head of the same row, one
                of which means "chosen" and one of which means nothing, is a
                row you have to read twice.
              */}
              {!picking && <Avatar name={s.fullName} />}
              <span style={{ flex: 1, minWidth: 0 }}>
                {/* Saint name above the given name, as the name is spoken. */}
                <div style={ui.subtle}>{s.saintName}</div>
                <b style={{ fontSize: 15.5 }}>{s.fullName}</b>
                {/*
                  The class is worth a line whenever the list spans more than
                  one — and ALWAYS when it is missing. "Chưa xếp lớp" is the
                  state this screen exists to fix, so it is never silent.
                */}
                {(scope.kind === 'all' || s.className === null) && (
                  <div
                    style={
                      s.className === null
                        ? { ...ui.subtle, color: 'var(--warn)', fontWeight: 600 }
                        : ui.subtle
                    }
                  >
                    {s.className ?? t('students.noClass')}
                  </div>
                )}
              </span>
              {/*
                A CHEVRON, no longer the word "Xem".
                Thirty rows that each end in the same verb is thirty copies
                of a fact the row already states by being tappable — and the
                word was also read out by the screen reader after every
                child's name. The glyph says "there is more behind this" in
                the width of a character, which is what the space at the end
                of a list row is for.
              */}
              {!picking && (
                <span style={{ color: 'var(--fg-disabled)', display: 'inline-flex' }}>
                  <ForwardArrow size={16} />
                </span>
              )}
            </button>
          );
        })}
        {data?.items.length === 0 && (
          <p style={{ ...ui.subtle, padding: 16, margin: 0 }}>
            {search ? t('students.emptySearch') : t('students.emptyClass')}
          </p>
        )}
      </section>

      {data && data.total > data.pageSize && (
        <div
          style={{
            display: 'flex',
            gap: 8,
            marginTop: 12,
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <button
            style={ui.backButton}
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            <ArrowLeftIcon />
            {t('students.prevPage')}
          </button>
          <span style={ui.subtle}>{t('students.page', { page: data.page })}</span>
          <button
            style={{ ...ui.backButton, padding: '8px 10px 8px 14px' }}
            disabled={to >= data.total}
            onClick={() => setPage((p) => p + 1)}
          >
            {t('students.nextPage')}
            <span style={{ display: 'inline-flex', transform: 'rotate(180deg)' }}>
              <ArrowLeftIcon />
            </span>
          </button>
        </div>
      )}
    </main>
  );
}

/**
 * ════════════════════════════════════════════════════════════════
 *  THE ADMIN STRIP — THREE THINGS, NEVER IN THE WAY
 * ════════════════════════════════════════════════════════════════
 *
 * Add a child, sort children into classes, and look for the ones with no
 * class yet. It sits ABOVE the list rather than in the header menu because
 * all three are about the list underneath — and it appears only for an admin,
 * so the screen a catechist opens is exactly the screen it was before.
 *
 * "Chưa xếp lớp" is a FILTER and not a warning banner. A count of unassigned
 * children that cannot be tapped is a number that makes somebody go looking;
 * a filter is the looking, already done.
 */
function RosterToolbar({
  scope,
  picking,
  selectedCount,
  assignment,
  adding,
  t,
  onAdd,
  onPick,
  onAssignment,
  onClear,
}: {
  scope: Exclude<StudentScope, { kind: 'picker' }>;
  picking: boolean;
  selectedCount: number;
  assignment: 'ANY' | 'UNASSIGNED';
  adding: boolean;
  t: Translate;
  onAdd: () => void;
  onPick: () => void;
  onAssignment: (next: 'ANY' | 'UNASSIGNED') => void;
  onClear: () => void;
}) {
  return (
    <div
      style={{
        display: 'flex',
        gap: 8,
        marginTop: 12,
        flexWrap: 'wrap',
        alignItems: 'center',
      }}
    >
      <button style={ui.secondaryButton} onClick={onAdd}>
        {adding ? t('common.cancel') : t('roster.addStudent')}
      </button>

      <button
        style={{
          ...ui.secondaryButton,
          ...(picking
            ? {
                background: 'var(--accent)',
                color: 'var(--primary-fg)',
                borderColor: 'var(--accent)',
              }
            : null),
        }}
        onClick={onPick}
      >
        {picking
          ? t('roster.pickingDone', { count: selectedCount })
          : t('roster.pick')}
      </button>

      {picking && selectedCount > 0 && (
        <button style={ui.linkButton} onClick={onClear}>
          {t('roster.clearSelection')}
        </button>
      )}

      {/*
        Only on the whole-parish list. Inside one class every child has a
        class by definition, so the filter there would be a control that can
        only ever return nothing.
      */}
      {scope.kind === 'all' && !picking && (
        <button
          style={{
            ...ui.secondaryButton,
            ...(assignment === 'UNASSIGNED'
              ? {
                  background: 'var(--warn-bg)',
                  color: 'var(--warn-fg)',
                  borderColor: 'var(--warn-border)',
                }
              : null),
          }}
          onClick={() =>
            onAssignment(assignment === 'UNASSIGNED' ? 'ANY' : 'UNASSIGNED')
          }
        >
          {assignment === 'UNASSIGNED'
            ? t('roster.showAll')
            : t('roster.showUnassigned')}
        </button>
      )}
    </div>
  );
}

/**
 * XẾP LỚP — the panel that appears once children are ticked.
 *
 * It names the DATE as prominently as the class, because the date is the half
 * that decides what the register says afterwards. Every roster in this app is
 * resolved as of the session's date, so a move dated today leaves October's
 * sheets exactly as they were, while a move backdated to September rewrites
 * which class those children were in that month. Both are legitimate; only
 * one of them is what somebody usually means.
 */
function AssignPanel({
  names,
  studentIds,
  t,
  onDone,
}: {
  names: string[];
  studentIds: string[];
  t: Translate;
  onDone: () => void;
}) {
  const classes = useQuery({ queryKey: ['classes'], queryFn: fetchClasses });
  const [classGroupId, setClassGroupId] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState(todayInParish());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const res = await assignStudents({
        studentIds,
        classGroupId,
        effectiveFrom,
      });
      const moved = res.results.filter((r) => r.outcome !== 'UNCHANGED').length;
      const unchanged = res.results.length - moved;
      // Reported as two numbers because re-running an assignment is normal —
      // the person doing xếp lớp cannot remember who they already did — and
      // "12 em" alone would read as twelve moves when it was three.
      setResult(
        t('roster.assigned', {
          moved,
          unchanged,
          className: res.className,
        }),
      );
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section style={{ ...ui.card, ...ui.confirmCard }}>
      <b>{t('roster.assignTitle', { count: studentIds.length })}</b>
      <div style={{ ...ui.subtle, marginTop: 4 }}>
        {names.slice(0, 6).join(' · ')}
        {names.length > 6 && ` … +${names.length - 6}`}
      </div>

      <label style={ui.label}>{t('roster.assignClass')}</label>
      <select
        style={ui.input}
        value={classGroupId}
        onChange={(e) => setClassGroupId(e.target.value)}
      >
        <option value="">{t('roster.assignPickClass')}</option>
        {(classes.data ?? []).map((c: MyClassSummary) => (
          <option key={c.classGroupId} value={c.classGroupId}>
            {c.divisionName} · {c.name}
          </option>
        ))}
      </select>

      <label style={ui.label}>{t('roster.assignFrom')}</label>
      <input
        type="date"
        style={ui.input}
        value={effectiveFrom}
        onChange={(e) => setEffectiveFrom(e.target.value)}
      />
      <p style={{ ...ui.subtle, marginTop: 6 }}>{t('roster.assignFromHint')}</p>

      <button
        style={{ ...ui.button, marginTop: 12 }}
        disabled={busy || classGroupId === ''}
        onClick={() => void submit()}
      >
        {busy ? t('common.saving') : t('roster.assignGo')}
      </button>

      {result && (
        <div className="rise" style={{ ...ui.banner, ...ui.infoBanner }}>
          {result}
        </div>
      )}
      {error && (
        <div className="rise" style={{ ...ui.banner, ...ui.dangerBanner }}>
          {error}
        </div>
      )}
    </section>
  );
}

/**
 * A new child.
 *
 * THE CLASS IS OPTIONAL, and the form says so. A child added in August before
 * xếp lớp is on the register with no class, appears under "chưa xếp lớp", and
 * is assigned in the same afternoon as everybody else. Demanding a class here
 * would mean inventing one — and an invented class is a child sitting on a
 * roster they were never in, marked absent every Sunday.
 *
 * Validated with the SHARED schema, so the message a person reads here is the
 * message the server would have produced.
 */
function AddStudentForm({
  defaultClassGroupId,
  t,
  onCancel,
  onDone,
}: {
  defaultClassGroupId: string | null;
  t: Translate;
  onCancel: () => void;
  onDone: () => void;
}) {
  const classes = useQuery({ queryKey: ['classes'], queryFn: fetchClasses });
  const [saintName, setSaintName] = useState('');
  const [fullName, setFullName] = useState('');
  const [gender, setGender] = useState<string>(Gender.MALE);
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [classGroupId, setClassGroupId] = useState(defaultClassGroupId ?? '');
  const [parentName, setParentName] = useState('');
  const [parentPhone, setParentPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = createStudentSchema.safeParse({
      saintName,
      fullName,
      gender,
      dateOfBirth: dateOfBirth || null,
      status: PersonStatus.ACTIVE,
      classGroupId: classGroupId || null,
      parentName: parentName || null,
      parentPhone: parentPhone || null,
    } satisfies Record<string, unknown>);

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? t('common.saveFailed'));
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await createStudent(parsed.data as CreateStudentDto);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} style={{ ...ui.card }}>
      <b>{t('roster.addStudent')}</b>

      <label style={ui.label}>{t('roster.saintName')}</label>
      <input
        style={ui.input}
        value={saintName}
        onChange={(e) => setSaintName(e.target.value)}
      />

      <label style={ui.label}>{t('roster.fullName')}</label>
      <input
        style={ui.input}
        value={fullName}
        onChange={(e) => setFullName(e.target.value)}
      />

      <label style={ui.label}>{t('roster.gender')}</label>
      <select
        style={ui.input}
        value={gender}
        onChange={(e) => setGender(e.target.value)}
      >
        <option value={Gender.MALE}>{t('roster.male')}</option>
        <option value={Gender.FEMALE}>{t('roster.female')}</option>
      </select>

      <label style={ui.label}>{t('roster.dateOfBirth')}</label>
      <input
        type="date"
        style={ui.input}
        value={dateOfBirth}
        onChange={(e) => setDateOfBirth(e.target.value)}
      />

      <label style={ui.label}>{t('roster.classOptional')}</label>
      <select
        style={ui.input}
        value={classGroupId}
        onChange={(e) => setClassGroupId(e.target.value)}
      >
        <option value="">{t('roster.classLater')}</option>
        {(classes.data ?? []).map((c: MyClassSummary) => (
          <option key={c.classGroupId} value={c.classGroupId}>
            {c.divisionName} · {c.name}
          </option>
        ))}
      </select>

      <label style={ui.label}>{t('roster.parentName')}</label>
      <input
        style={ui.input}
        value={parentName}
        onChange={(e) => setParentName(e.target.value)}
      />

      <label style={ui.label}>{t('roster.parentPhone')}</label>
      <input
        style={ui.input}
        inputMode="tel"
        value={parentPhone}
        onChange={(e) => setParentPhone(e.target.value)}
      />

      {error && <div style={ui.error}>{error}</div>}

      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <button
          type="submit"
          style={{ ...ui.button, marginTop: 0, width: 'auto' }}
          disabled={busy}
        >
          {busy ? t('common.saving') : t('roster.addGo')}
        </button>
        <button type="button" style={ui.secondaryButton} onClick={onCancel}>
          {t('common.cancel')}
        </button>
      </div>
    </form>
  );
}

/** Today in the parish, as YYYY-MM-DD. Never the device's timezone. */
function todayInParish(): string {
  return new Date().toLocaleDateString('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
  });
}
