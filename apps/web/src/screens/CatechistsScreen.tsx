import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CatechistLevel,
  Gender,
  PersonStatus,
  createCatechistSchema,
  type CreateCatechistDto,
} from '@benhai/shared';
import { ApiError, type FieldIssue } from '../lib/api';
import { createCatechist, fetchCatechists } from '../lib/catechists-api';
import { fetchClasses } from '../lib/students-api';
import { AppHeader } from '../lib/AppHeader';
import { Avatar } from '../lib/Avatar';
import { ArrowLeftIcon, ForwardArrow } from '../lib/icons';
import { useT, type Translate } from '../lib/i18n';
import { useNav } from '../lib/nav';
import { ui } from '../lib/ui';

/**
 * ════════════════════════════════════════════════════════════════
 *  THE STAFF REGISTER — ONE SCREEN, THREE QUESTIONS
 * ════════════════════════════════════════════════════════════════
 *
 * The academic board opens this to answer one of three things, and the
 * filters are those three things rather than a generic query builder:
 *
 *   "ai chưa có lớp?"        → the assignment filter
 *   "còn ai là dự trưởng?"   → the level filter
 *   "anh Nam số mấy?"        → the search box
 *
 * ADMIN and MANAGER only, and that is enforced by the SERVER — every route
 * behind this screen is closed to a catechist. The menu entry is hidden for
 * everybody else as a courtesy, not as the control: a hidden button is a
 * decoration, and the day somebody deep-links past it the API is what has to
 * say no. See CatechistsController.
 *
 * Everything about a single person — editing, class postings, their login —
 * lives on CatechistProfileScreen. This screen finds people; it does not
 * change them, apart from the one form that adds a new one.
 */

const PAGE_SIZE = 50;

type Assignment = 'ANY' | 'ASSIGNED' | 'UNASSIGNED';

export function CatechistsScreen({
  onOpenCatechist,
}: {
  onOpenCatechist: (personId: string) => void;
}) {
  const t = useT();
  const { go } = useNav();

  /**
   * `term` is what is being typed; `search` is what has been ASKED FOR — the
   * same split as the student roster, and for the same reason: the database
   * is allowed to fall asleep (README decision #10), so the query runs on
   * submit rather than on every keystroke.
   */
  const [term, setTerm] = useState('');
  const [search, setSearch] = useState('');
  const [level, setLevel] = useState<'' | CatechistLevel>('');
  const [assignment, setAssignment] = useState<Assignment>('ANY');
  const [status, setStatus] = useState<'' | PersonStatus>(PersonStatus.ACTIVE);
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);

  const list = useQuery({
    queryKey: ['catechists', search, level, assignment, status, page],
    queryFn: () =>
      fetchCatechists({
        q: search,
        level: level || null,
        assignment,
        status: status || null,
        page,
        pageSize: PAGE_SIZE,
      }),
    placeholderData: (previous) => previous,
  });

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    setPage(1);
    setSearch(term.trim());
  }

  /** Any filter change starts again at page one — page 3 of a new filter is nowhere. */
  const refilter = <T,>(set: (v: T) => void) => (value: T) => {
    setPage(1);
    set(value);
  };

  const data = list.data;
  const from = data && data.total > 0 ? (data.page - 1) * data.pageSize + 1 : 0;
  const to = data ? Math.min(data.page * data.pageSize, data.total) : 0;

  return (
    <main className="page">
      <AppHeader
        title={t('catechists.title')}
        subtitle={
          <>
            {list.isLoading && t('common.loading')}
            {data &&
              (data.total === 0
                ? t('catechists.noMatch')
                : t('catechists.range', { from, to, total: data.total }))}
          </>
        }
        /*
          No role check on back, unlike the student roster: every route behind
          this screen is ADMIN/MANAGER already, so anybody who can see it
          walked in through the hub.
        */
        back={{ label: t('manage.backToList'), onClick: () => go({ name: 'manage' }) }}
      />

      <form onSubmit={submitSearch} style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <input
          style={{ ...ui.input, flex: 1 }}
          value={term}
          placeholder={t('catechists.searchPlaceholder')}
          enterKeyHint="search"
          autoCapitalize="none"
          autoCorrect="off"
          onChange={(e) => setTerm(e.target.value)}
        />
        <button style={{ ...ui.secondaryButton, flexShrink: 0 }} type="submit">
          {t('common.search')}
        </button>
      </form>

      {/*
        Three selects on one wrapping row. They are SELECTS and not chips
        because each is a whole-list question with a default that is not
        "everything": the status filter starts on ACTIVE, so the register
        opens showing the people who are actually here, and finding a leaver
        is a deliberate act rather than something you scroll past thirty
        retired names to avoid.
      */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 8,
          marginTop: 10,
        }}
      >
        <select
          aria-label={t('catechists.filterLevel')}
          style={{ ...ui.input, width: 'auto', flex: '1 1 140px' }}
          value={level}
          onChange={(e) => refilter(setLevel)(e.target.value as CatechistLevel | '')}
        >
          <option value="">{t('catechists.level.all')}</option>
          <option value={CatechistLevel.HUYNH_TRUONG}>
            {t('level.HUYNH_TRUONG')}
          </option>
          <option value={CatechistLevel.DU_TRUONG}>{t('level.DU_TRUONG')}</option>
        </select>

        <select
          aria-label={t('catechists.filterAssignment')}
          style={{ ...ui.input, width: 'auto', flex: '1 1 140px' }}
          value={assignment}
          onChange={(e) => refilter(setAssignment)(e.target.value as Assignment)}
        >
          <option value="ANY">{t('catechists.assignment.ANY')}</option>
          <option value="ASSIGNED">{t('catechists.assignment.ASSIGNED')}</option>
          <option value="UNASSIGNED">
            {t('catechists.assignment.UNASSIGNED')}
          </option>
        </select>

        <select
          aria-label={t('catechists.filterStatus')}
          style={{ ...ui.input, width: 'auto', flex: '1 1 140px' }}
          value={status}
          onChange={(e) => refilter(setStatus)(e.target.value as PersonStatus | '')}
        >
          <option value={PersonStatus.ACTIVE}>{t('cat.f.active')}</option>
          <option value={PersonStatus.INACTIVE}>{t('cat.f.inactive')}</option>
          <option value="">{t('catechists.status.all')}</option>
        </select>
      </div>

      {list.isError && <div style={ui.error}>{t('catechists.loadFailed')}</div>}

      <section style={{ ...ui.card, padding: 0, overflow: 'hidden' }}>
        {data?.items.map((c) => (
          <button
            key={c.personId}
            style={ui.row}
            onClick={() => onOpenCatechist(c.personId)}
          >
            <Avatar name={c.fullName} />
            <span style={{ flex: 1, minWidth: 0 }}>
              {/* Saint name above the given name, as the name is spoken. */}
              <div style={ui.subtle}>{c.saintName}</div>
              <b style={{ fontSize: 15.5 }}>{c.fullName}</b>
              <div style={ui.subtle}>
                {t(`level.${c.level}`)}
                {' · '}
                {c.classNames ?? t('catechists.noClass')}
              </div>
              {/*
                The account line only appears when there is something to say
                about it. "Chưa có tài khoản" is worth a line — it is the
                thing an admin came to fix — and so is a login that has been
                switched off. A working account says nothing, because a
                register where every row carries "bình thường" is a register
                nobody reads.
              */}
              {!c.account && (
                <div style={{ ...ui.subtle, color: 'var(--warn-fg)' }}>
                  {t('catechists.noAccount')}
                </div>
              )}
              {c.account && !c.account.isActive && (
                <div style={{ ...ui.subtle, color: 'var(--danger)' }}>
                  {t('catechists.accountDisabled', {
                    username: c.account.username,
                  })}
                </div>
              )}
            </span>
            {/* A chevron rather than the word "Xem" — see the note on the
                same change in StudentsScreen. */}
            <span style={{ color: 'var(--fg-disabled)', display: 'inline-flex' }}>
              <ForwardArrow size={16} />
            </span>
          </button>
        ))}
        {data?.items.length === 0 && (
          <p style={{ ...ui.subtle, padding: 16, margin: 0 }}>
            {t('catechists.empty')}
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

      {/*
        ADMIN ONLY, from the SERVER's flag on the list payload — putting
        somebody on the register and posting them to a class are access
        grants, not housekeeping (see CatechistsController). The board still
        edits every row it always did; it no longer adds rows.
      */}
      {!data?.canManageRoster ? null : creating ? (
        <CreateForm
          onDone={(personId) => {
            setCreating(false);
            // Straight onto the new person's page: adding somebody is almost
            // never the whole job — the next thing is their class or their
            // login, and both live there.
            onOpenCatechist(personId);
          }}
          onCancel={() => setCreating(false)}
        />
      ) : (
        <button style={ui.button} onClick={() => setCreating(true)}>
          {t('catechists.new')}
        </button>
      )}
    </main>
  );
}

/**
 * ════════════════════════════════════════════════════════════════
 *  ADDING SOMEBODY TO THE REGISTER
 * ════════════════════════════════════════════════════════════════
 *
 * The first class is OPTIONAL here, and that is the whole shape of the form.
 * People are recruited in August and posted in September; a form that
 * demanded a class would either block the entry or invite somebody to pick
 * a wrong one to get past it — and a wrong posting is what grants access to
 * a class's records.
 *
 * NO ACCOUNT FIELDS. Being on the register and being able to sign in are
 * different facts (see the shared contract), the login is ADMIN-only, and it
 * is issued from the person's own page where the temporary password can be
 * shown and read out on the spot.
 */
function CreateForm({
  onDone,
  onCancel,
}: {
  onDone: (personId: string) => void;
  onCancel: () => void;
}) {
  const t = useT();
  const queryClient = useQueryClient();
  const classes = useQuery({ queryKey: ['classes'], queryFn: fetchClasses });

  const [form, setForm] = useState({
    saintName: '',
    fullName: '',
    gender: Gender.MALE as Gender,
    level: CatechistLevel.HUYNH_TRUONG as CatechistLevel,
    dateOfBirth: '',
    joinedAt: '',
    phone: '',
    classGroupId: '',
    isPrimary: false,
  });
  const [issues, setIssues] = useState<FieldIssue[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((f) => ({ ...f, [key]: value }));
  const fieldError = (name: string) =>
    issues.find((i) => i.field === name)?.message;

  const save = useMutation({
    mutationFn: (dto: CreateCatechistDto) => createCatechist(dto),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: ['catechists'] });
      // The class list carries a "phụ trách" tag and a head count, both of
      // which a new posting changes.
      await queryClient.invalidateQueries({ queryKey: ['classes'] });
      onDone(created.personId);
    },
    onError: (error) => {
      if (error instanceof ApiError) {
        setIssues(error.issues ?? []);
        setMessage(error.message);
      } else {
        setMessage(t('common.noServer'));
      }
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    setMessage(null);

    // Validated with the SAME schema the backend uses — the server still
    // validates, because a client check is a convenience and never a control.
    const parsed = createCatechistSchema.safeParse({
      saintName: form.saintName.trim(),
      fullName: form.fullName.trim(),
      gender: form.gender,
      level: form.level,
      dateOfBirth: form.dateOfBirth || null,
      joinedAt: form.joinedAt || null,
      phone: form.phone.trim() || null,
      status: PersonStatus.ACTIVE,
      classGroupId: form.classGroupId || null,
      // Homeroom is meaningless without a class, and sending it anyway would
      // demote whoever currently holds it on a class nobody selected.
      isPrimary: form.classGroupId ? form.isPrimary : false,
    });
    if (!parsed.success) {
      setIssues(
        parsed.error.issues.map((i) => ({
          field: i.path.join('.'),
          message: i.message,
        })),
      );
      return;
    }
    setIssues([]);
    save.mutate(parsed.data);
  }

  return (
    <form onSubmit={submit} style={ui.card} noValidate>
      <b>{t('catechists.newTitle')}</b>

      <PersonFields form={form} set={set} fieldError={fieldError} t={t} />

      <label style={ui.label} htmlFor="new-class">
        {t('cat.assignClass')}
      </label>
      <select
        id="new-class"
        style={ui.input}
        value={form.classGroupId}
        onChange={(e) => set('classGroupId', e.target.value)}
      >
        <option value="">{t('cat.assignLater')}</option>
        {classes.data?.map((c) => (
          <option key={c.classGroupId} value={c.classGroupId}>
            {c.name} · {c.divisionName}
          </option>
        ))}
      </select>

      {form.classGroupId && (
        <label
          style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12 }}
        >
          <input
            type="checkbox"
            checked={form.isPrimary}
            onChange={(e) => set('isPrimary', e.target.checked)}
          />
          <span>
            {t('cat.assignPrimary')}
            <span style={{ ...ui.subtle, display: 'block' }}>
              {t('cat.assignPrimaryHint')}
            </span>
          </span>
        </label>
      )}

      {message && <div style={{ ...ui.error, marginTop: 14 }}>{message}</div>}

      <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
        <button style={{ ...ui.button, marginTop: 0 }} type="submit" disabled={save.isPending}>
          {save.isPending ? t('catechists.creating') : t('catechists.create')}
        </button>
        <button
          type="button"
          style={{ ...ui.backButton, flexShrink: 0 }}
          onClick={onCancel}
        >
          {t('common.cancel')}
        </button>
      </div>
    </form>
  );
}

/**
 * The fields a catechist and a new catechist have in common.
 *
 * Shared with the edit form on the profile screen through this component
 * rather than by copying the markup: the two forms write the same columns,
 * and a field added to one and forgotten in the other is a field that can
 * only ever be filled in on whichever screen remembered it.
 */
export function PersonFields<
  T extends {
    saintName: string;
    fullName: string;
    gender: Gender;
    level: CatechistLevel;
    dateOfBirth: string;
    joinedAt: string;
    phone: string;
  },
>({
  form,
  set,
  fieldError,
  t,
}: {
  form: T;
  set: <K extends keyof T>(key: K, value: T[K]) => void;
  fieldError: (name: string) => string | undefined;
  t: Translate;
}) {
  return (
    <>
      <label style={ui.label} htmlFor="saintName">
        {t('cat.f.saintName')}
      </label>
      <input
        id="saintName"
        style={ui.input}
        value={form.saintName}
        onChange={(e) => set('saintName' as keyof T, e.target.value as T[keyof T])}
      />
      {fieldError('saintName') && (
        <div style={ui.error}>{fieldError('saintName')}</div>
      )}

      <label style={ui.label} htmlFor="fullName">
        {t('cat.f.fullName')}
      </label>
      <input
        id="fullName"
        style={ui.input}
        value={form.fullName}
        onChange={(e) => set('fullName' as keyof T, e.target.value as T[keyof T])}
      />
      {fieldError('fullName') && (
        <div style={ui.error}>{fieldError('fullName')}</div>
      )}

      <label style={ui.label} htmlFor="level">
        {t('cat.f.level')}
      </label>
      <select
        id="level"
        style={ui.input}
        value={form.level}
        onChange={(e) => set('level' as keyof T, e.target.value as T[keyof T])}
      >
        <option value={CatechistLevel.HUYNH_TRUONG}>
          {t('level.HUYNH_TRUONG')}
        </option>
        <option value={CatechistLevel.DU_TRUONG}>{t('level.DU_TRUONG')}</option>
      </select>

      <label style={ui.label} htmlFor="gender">
        {t('cat.f.gender')}
      </label>
      <select
        id="gender"
        style={ui.input}
        value={form.gender}
        onChange={(e) => set('gender' as keyof T, e.target.value as T[keyof T])}
      >
        <option value={Gender.MALE}>{t('cat.f.male')}</option>
        <option value={Gender.FEMALE}>{t('cat.f.female')}</option>
      </select>

      <label style={ui.label} htmlFor="dateOfBirth">
        {t('cat.f.dob')}
      </label>
      <input
        id="dateOfBirth"
        type="date"
        style={ui.input}
        value={form.dateOfBirth}
        onChange={(e) =>
          set('dateOfBirth' as keyof T, e.target.value as T[keyof T])
        }
      />
      {fieldError('dateOfBirth') && (
        <div style={ui.error}>{fieldError('dateOfBirth')}</div>
      )}

      <label style={ui.label} htmlFor="joinedAt">
        {t('cat.f.joinedAt')}
      </label>
      <input
        id="joinedAt"
        type="date"
        style={ui.input}
        value={form.joinedAt}
        onChange={(e) => set('joinedAt' as keyof T, e.target.value as T[keyof T])}
      />
      {fieldError('joinedAt') && (
        <div style={ui.error}>{fieldError('joinedAt')}</div>
      )}

      <label style={ui.label} htmlFor="phone">
        {t('cat.f.phone')}
      </label>
      <input
        id="phone"
        type="tel"
        inputMode="tel"
        style={ui.input}
        value={form.phone}
        onChange={(e) => set('phone' as keyof T, e.target.value as T[keyof T])}
      />
      {fieldError('phone') && <div style={ui.error}>{fieldError('phone')}</div>}
    </>
  );
}
