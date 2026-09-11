import { useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Gender,
  PersonStatus,
  UserRole,
  assignCatechistSchema,
  createAccountSchema,
  updateCatechistSchema,
  type CatechistAssignmentRow,
  type CatechistProfilePayload,
  type TempPasswordPayload,
  type UpdateCatechistDto,
} from '@benhai/shared';
import { ApiError, type FieldIssue } from '../lib/api';
import {
  archiveCatechist,
  assignCatechist,
  createAccount,
  deleteCatechist,
  endAssignment,
  fetchCatechist,
  resetAccountPassword,
  restoreCatechist,
  updateAccount,
  updateCatechist,
} from '../lib/catechists-api';
import { fetchClasses } from '../lib/students-api';
import { AppHeader } from '../lib/AppHeader';
import { RosterActions } from '../lib/RosterActions';
import { formatDate, formatTime } from '../lib/format';
import { ArrowLeftIcon } from '../lib/icons';
import { useT } from '../lib/i18n';
import { ui } from '../lib/ui';
import { PersonFields } from './CatechistsScreen';

/**
 * ════════════════════════════════════════════════════════════════
 *  ONE CATECHIST — THE PERSON, THE POSTINGS, THE LOGIN
 * ════════════════════════════════════════════════════════════════
 *
 * Three cards, in the order the board thinks about somebody: who they are,
 * what class they are in front of, and whether they can sign in.
 *
 * THE MIDDLE CARD IS THE ONE THAT MATTERS. A class posting is not a label —
 * it is the only thing that grants a catechist access to a class's children,
 * their attendance and their parents' phone numbers (ClassScopeService reads
 * exactly that row on every request). So the card says what is in force
 * TODAY, using the server's own judgement (`isActive`), and ending a posting
 * is a dated act rather than a delete.
 *
 * `canEdit` and `canManageAccount` come from the server. Nothing here works
 * out permissions from a role string of its own — the same rule as the
 * student profile: two implementations of one question, and the screen's is
 * the one nobody tests.
 */
export function CatechistProfileScreen({
  personId,
  onBack,
}: {
  personId: string;
  onBack: () => void;
}) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const queryClient = useQueryClient();

  const profile = useQuery({
    queryKey: ['catechist', personId],
    queryFn: () => fetchCatechist(personId),
  });

  if (profile.isLoading) {
    return (
      <main className="page">
        <button style={ui.backButton} onClick={onBack}>
          <ArrowLeftIcon />
          {t('common.back')}
        </button>
        <p style={{ marginTop: 16 }}>{t('common.loading')}</p>
      </main>
    );
  }

  if (profile.isError || !profile.data) {
    const status = profile.error instanceof ApiError ? profile.error.status : 0;
    return (
      <main className="page">
        {/* The menu belongs on this branch too — a 403 is a screen somebody
            can be left sitting on, not a flicker on the way elsewhere. */}
        <AppHeader
          title={t('catechists.title')}
          back={{ label: t('common.back'), onClick: onBack }}
        />
        <div style={{ ...ui.error, marginTop: 16 }}>
          {status === 403
            ? t('cat.forbidden')
            : status === 404
              ? t('cat.notFound')
              : t('cat.loadFailed')}
        </div>
      </main>
    );
  }

  const person = profile.data;
  const current = person.assignments.filter((a) => a.isCurrentYear);
  const active = current.filter((a) => a.isActive);

  return (
    <main className="page">
      <AppHeader
        title={person.fullName}
        avatarName={person.fullName}
        back={{ label: t('catechists.title'), onClick: onBack }}
        subtitle={
          <>
            {person.saintName} · {t(`level.${person.level}`)}
            {' · '}
            {active.length > 0
              ? active.map((a) => a.className).join(', ')
              : t('catechists.noClass')}
          </>
        }
      />

      {person.status === PersonStatus.INACTIVE && (
        <div style={{ ...ui.banner, ...ui.warnBanner }}>
          {t('cat.inactiveBanner')}
        </div>
      )}

      {editing ? (
        <EditForm
          person={person}
          onDone={() => setEditing(false)}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <section style={ui.card}>
          <b>{t('cat.personal')}</b>
          <Facts
            rows={[
              [t('cat.f.saintName'), person.saintName],
              [t('cat.f.fullName'), person.fullName],
              [t('cat.f.level'), t(`level.${person.level}`)],
              [
                t('cat.f.gender'),
                person.gender === Gender.MALE ? t('cat.f.male') : t('cat.f.female'),
              ],
              [t('cat.f.dob'), formatDate(person.dateOfBirth)],
              [t('cat.f.joinedAt'), formatDate(person.joinedAt)],
              [t('cat.f.phone'), person.phone ?? '—'],
              [
                t('cat.f.status'),
                person.status === PersonStatus.ACTIVE
                  ? t('cat.f.active')
                  : t('cat.f.inactive'),
              ],
            ]}
          />
          {person.generalNote && (
            <p style={{ marginBottom: 0 }}>
              <span style={ui.subtle}>{t('cat.f.note')}</span>
              <br />
              {person.generalNote}
            </p>
          )}
          {person.canEdit && (
            <button
              style={{ ...ui.secondaryButton, marginTop: 16 }}
              onClick={() => setEditing(true)}
            >
              {t('cat.edit')}
            </button>
          )}
        </section>
      )}

      <AssignmentsCard person={person} current={current} />
      <AccountCard person={person} />

      {/*
        LAST ON THE PAGE, ADMIN ONLY, and `canManageRoster` is the SERVER's
        answer rather than a role string read here.

        "Cho nghỉ" is three writes in one: every posting closes on a date, the
        LOGIN IS SWITCHED OFF, and the person goes inactive. The middle one is
        the part an archive of the person alone would miss and the part that
        actually matters — somebody marked inactive whose account still works
        can still sign in and open every class they held.
      */}
      {person.canManageRoster && (
        <RosterActions
          personName={person.fullName}
          inactive={person.status !== PersonStatus.ACTIVE}
          labels={{
            archive: 'roster.archiveCatechist',
            archiveHint: 'roster.archiveCatechistHint',
          }}
          busy={false}
          onArchive={async (dto) => {
            const result = await archiveCatechist(person.personId, dto);
            await queryClient.invalidateQueries({
              queryKey: ['catechist', person.personId],
            });
            return result;
          }}
          onRestore={async () => {
            const result = await restoreCatechist(person.personId);
            await queryClient.invalidateQueries({
              queryKey: ['catechist', person.personId],
            });
            return result;
          }}
          onDelete={async () => {
            const result = await deleteCatechist(person.personId);
            // Gone: staying on the page would render a profile that no
            // longer exists and 404 on the next fetch.
            onBack();
            return result;
          }}
        />
      )}
    </main>
  );
}

// ─────────────────────────────────────────────────────────────────
//  POSTINGS
// ─────────────────────────────────────────────────────────────────

function AssignmentsCard({
  person,
  current,
}: {
  person: CatechistProfilePayload;
  current: CatechistAssignmentRow[];
}) {
  const t = useT();
  const [assigning, setAssigning] = useState(false);
  const past = person.assignments.filter((a) => !a.isCurrentYear);

  return (
    <section style={ui.card}>
      <b>{t('cat.assignments')}</b>
      <p style={{ ...ui.subtle, marginTop: 4 }}>{t('cat.assignmentsHint')}</p>

      {current.length === 0 && (
        <p style={{ ...ui.subtle, marginTop: 12 }}>{t('cat.noCurrent')}</p>
      )}
      {current.map((a) => (
        <AssignmentRow key={a.enrollmentId} person={person} row={a} />
      ))}

      {/*
        canManageRoster, not canEdit: a posting is what ClassScopeService
        reads on every request to decide whose children this person may see,
        so assigning one is an access grant rather than an edit. The board
        still corrects the row above; only an admin changes the postings.
      */}
      {person.canManageRoster &&
        (assigning ? (
          <AssignForm
            person={person}
            onDone={() => setAssigning(false)}
            onCancel={() => setAssigning(false)}
          />
        ) : (
          <button
            style={{ ...ui.secondaryButton, marginTop: 16 }}
            onClick={() => setAssigning(true)}
          >
            {t('cat.assign')}
          </button>
        ))}

      {/*
        Past years are a flat list of one-liners, not panels to open. Unlike a
        child's history — where each year holds a term of attendance worth
        reading — a catechist's past year IS the one line: which class, from
        when to when. There is nothing behind it to fetch.
      */}
      {past.length > 0 && (
        <div style={{ marginTop: 18 }}>
          <div style={ui.subtle}>{t('cat.pastYears')}</div>
          {past.map((a) => (
            <div
              key={a.enrollmentId}
              style={{ ...ui.subtle, paddingTop: 8, paddingBottom: 8 }}
            >
              <b style={{ color: 'var(--fg-soft)' }}>{a.academicYearName}</b>
              {' · '}
              {a.className ?? t('catechists.noClass')}
              {a.isPrimary && ` · ${t('cat.homeroom')}`}
              {' · '}
              {formatDate(a.effectiveFrom)}
              {a.effectiveTo ? ` – ${formatDate(a.effectiveTo)}` : ''}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function AssignmentRow({
  person,
  row,
}: {
  person: CatechistProfilePayload;
  row: CatechistAssignmentRow;
}) {
  const t = useT();
  const queryClient = useQueryClient();
  const [ending, setEnding] = useState(false);
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [message, setMessage] = useState<string | null>(null);

  const end = useMutation({
    mutationFn: () =>
      endAssignment(person.personId, row.enrollmentId, { effectiveTo: date }),
    onSuccess: async (updated) => {
      queryClient.setQueryData(['catechist', person.personId], updated);
      await queryClient.invalidateQueries({ queryKey: ['catechists'] });
      await queryClient.invalidateQueries({ queryKey: ['classes'] });
      setEnding(false);
    },
    onError: (error) =>
      setMessage(error instanceof ApiError ? error.message : t('common.noServer')),
  });

  return (
    <div
      style={{
        ...ui.card,
        marginTop: 12,
        // A finished posting is drawn as a plain card. Only what is in force
        // today gets the accent, because the question this card answers is
        // "who can open this class right now".
        borderColor: row.isActive ? 'var(--accent-border)' : 'var(--border)',
        background: row.isActive ? 'var(--accent-bg)' : 'var(--bg-sunken)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <b style={{ flex: 1, minWidth: 0 }}>
          {row.className ?? t('catechists.noClass')}
        </b>
        <span style={ui.subtle}>
          {row.isPrimary ? t('cat.homeroom') : t('cat.assistant')}
        </span>
      </div>
      <div style={{ ...ui.subtle, marginTop: 4 }}>
        {row.divisionName ? `${row.divisionName} · ` : ''}
        {t('cat.studentCount', { count: row.studentCount })}
      </div>
      <div style={{ ...ui.subtle, marginTop: 2 }}>
        {t('cat.window', {
          from: formatDate(row.effectiveFrom),
          to: row.effectiveTo ? formatDate(row.effectiveTo) : t('cat.ongoing'),
        })}
        {!row.isActive && ` · ${t('cat.ended')}`}
      </div>

      {/* Ending a posting revokes access, so it follows the same flag. */}
      {person.canManageRoster && row.isActive && !ending && (
        <button
          style={{ ...ui.dangerButton, marginTop: 12 }}
          onClick={() => setEnding(true)}
        >
          {t('cat.end')}
        </button>
      )}

      {ending && (
        <div style={{ marginTop: 12 }}>
          {/*
            A date, and a sentence saying what the date does. "Xóa phân công"
            would be the wrong word for this and the wrong idea: the sheets
            already taken under this posting keep pointing at it, and access
            stops on the day chosen here — which may well be next Sunday
            rather than today.
          */}
          <div style={{ ...ui.banner, ...ui.warnBanner, marginTop: 0 }}>
            {t('cat.endHint')}
          </div>
          <label style={ui.label} htmlFor={`end-${row.enrollmentId}`}>
            {t('cat.endOn')}
          </label>
          <input
            id={`end-${row.enrollmentId}`}
            type="date"
            style={ui.input}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
          {message && <div style={ui.error}>{message}</div>}
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <button
              style={{ ...ui.dangerButton, flex: 1 }}
              disabled={end.isPending}
              onClick={() => {
                setMessage(null);
                end.mutate();
              }}
            >
              {end.isPending ? t('common.saving') : t('cat.endConfirm')}
            </button>
            <button style={ui.backButton} onClick={() => setEnding(false)}>
              {t('common.cancel')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function AssignForm({
  person,
  onDone,
  onCancel,
}: {
  person: CatechistProfilePayload;
  onDone: () => void;
  onCancel: () => void;
}) {
  const t = useT();
  const queryClient = useQueryClient();
  const classes = useQuery({ queryKey: ['classes'], queryFn: fetchClasses });

  const [classGroupId, setClassGroupId] = useState('');
  const [isPrimary, setIsPrimary] = useState(false);
  const [from, setFrom] = useState(() => new Date().toISOString().slice(0, 10));
  const [message, setMessage] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () =>
      assignCatechist(
        person.personId,
        assignCatechistSchema.parse({
          classGroupId,
          isPrimary,
          effectiveFrom: from || null,
        }),
      ),
    onSuccess: async (updated) => {
      queryClient.setQueryData(['catechist', person.personId], updated);
      await queryClient.invalidateQueries({ queryKey: ['catechists'] });
      await queryClient.invalidateQueries({ queryKey: ['classes'] });
      onDone();
    },
    onError: (error) =>
      setMessage(error instanceof ApiError ? error.message : t('common.noServer')),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    setMessage(null);
    if (!classGroupId) {
      setMessage(t('cat.pickClass'));
      return;
    }
    save.mutate();
  }

  return (
    <form onSubmit={submit} style={{ marginTop: 16 }} noValidate>
      <label style={ui.label} htmlFor="assign-class">
        {t('cat.assignClass')}
      </label>
      <select
        id="assign-class"
        style={ui.input}
        value={classGroupId}
        onChange={(e) => setClassGroupId(e.target.value)}
      >
        <option value="">{t('cat.pickClass')}</option>
        {classes.data?.map((c) => (
          <option key={c.classGroupId} value={c.classGroupId}>
            {c.name} · {c.divisionName}
          </option>
        ))}
      </select>

      <label style={ui.label} htmlFor="assign-from">
        {t('cat.assignFrom')}
      </label>
      <input
        id="assign-from"
        type="date"
        style={ui.input}
        value={from}
        onChange={(e) => setFrom(e.target.value)}
      />

      <label
        style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12 }}
      >
        <input
          type="checkbox"
          checked={isPrimary}
          onChange={(e) => setIsPrimary(e.target.checked)}
        />
        <span>
          {t('cat.assignPrimary')}
          <span style={{ ...ui.subtle, display: 'block' }}>
            {t('cat.assignPrimaryHint')}
          </span>
        </span>
      </label>

      {message && <div style={{ ...ui.error, marginTop: 12 }}>{message}</div>}

      <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
        <button
          style={{ ...ui.button, marginTop: 0 }}
          type="submit"
          disabled={save.isPending}
        >
          {save.isPending ? t('common.saving') : t('cat.assignSubmit')}
        </button>
        <button type="button" style={ui.backButton} onClick={onCancel}>
          {t('common.cancel')}
        </button>
      </div>
    </form>
  );
}

// ─────────────────────────────────────────────────────────────────
//  THE LOGIN
// ─────────────────────────────────────────────────────────────────

/**
 * Read by the academic board, WRITTEN only by an admin.
 *
 * The board seeing the username and whether the account works is not a
 * courtesy — "chị Lan không đăng nhập được" is a question they get asked
 * first, and being able to see "tài khoản đã bị vô hiệu hóa" is the
 * difference between passing it to the admin and spending Sunday morning on
 * it. What they cannot do is change any of it.
 */
function AccountCard({ person }: { person: CatechistProfilePayload }) {
  const t = useT();
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [issued, setIssued] = useState<TempPasswordPayload | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const account = person.account;

  const onMutationError = (error: unknown) =>
    setMessage(error instanceof ApiError ? error.message : t('common.noServer'));

  const reset = useMutation({
    mutationFn: () => resetAccountPassword(person.personId),
    onSuccess: async (payload) => {
      setIssued(payload);
      setConfirmReset(false);
      await queryClient.invalidateQueries({ queryKey: ['catechist', person.personId] });
    },
    onError: onMutationError,
  });

  const patch = useMutation({
    mutationFn: (dto: { role?: UserRole; isActive?: boolean }) =>
      updateAccount(person.personId, dto),
    onSuccess: async (updated) => {
      queryClient.setQueryData(['catechist', person.personId], updated);
      await queryClient.invalidateQueries({ queryKey: ['catechists'] });
    },
    onError: onMutationError,
  });

  return (
    <section style={ui.card}>
      <b>{t('cat.account')}</b>

      {!account && (
        <>
          <p style={{ ...ui.subtle, marginTop: 6 }}>{t('cat.accountNoneHint')}</p>
          {person.canManageAccount ? (
            creating ? (
              <CreateAccountForm
                person={person}
                onIssued={(payload) => {
                  setIssued(payload);
                  setCreating(false);
                }}
                onCancel={() => setCreating(false)}
              />
            ) : (
              <button
                style={{ ...ui.secondaryButton, marginTop: 12 }}
                onClick={() => setCreating(true)}
              >
                {t('cat.createAccount')}
              </button>
            )
          ) : (
            <p style={ui.subtle}>{t('cat.adminOnly')}</p>
          )}
        </>
      )}

      {account && (
        <>
          <Facts
            rows={[
              [t('cat.accountUsername'), account.username],
              [t('cat.accountRole'), t(`role.${account.role}`)],
              [
                t('cat.accountState'),
                account.isActive ? t('cat.accountActive') : t('cat.accountOff'),
              ],
              [
                t('cat.accountLastLogin'),
                account.lastLoginAt
                  ? `${formatTime(account.lastLoginAt)} ${formatDate(
                      account.lastLoginAt.slice(0, 10),
                    )}`
                  : t('cat.accountNever'),
              ],
            ]}
          />

          {account.mustChangePassword && (
            <div style={{ ...ui.banner, ...ui.warnBanner }}>
              {t('cat.mustChange')}
            </div>
          )}
          {!account.isActive && (
            <div style={{ ...ui.banner, ...ui.dangerBanner }}>
              {t('cat.offBanner')}
            </div>
          )}

          {person.canManageAccount ? (
            <>
              <label style={ui.label} htmlFor="account-role">
                {t('cat.accountRole')}
              </label>
              <select
                id="account-role"
                style={ui.input}
                value={account.role}
                disabled={patch.isPending}
                onChange={(e) => {
                  setMessage(null);
                  patch.mutate({ role: e.target.value as UserRole });
                }}
              >
                {ROLE_ORDER.map((role) => (
                  <option key={role} value={role}>
                    {t(`role.${role}`)}
                  </option>
                ))}
              </select>
              <p style={{ ...ui.subtle, marginTop: 6 }}>{t('cat.roleHint')}</p>

              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 8,
                  marginTop: 16,
                }}
              >
                <button
                  style={ui.secondaryButton}
                  disabled={reset.isPending}
                  onClick={() => {
                    setMessage(null);
                    setConfirmReset(true);
                  }}
                >
                  {t('cat.resetPassword')}
                </button>
                <button
                  style={account.isActive ? ui.dangerButton : ui.secondaryButton}
                  disabled={patch.isPending}
                  onClick={() => {
                    setMessage(null);
                    patch.mutate({ isActive: !account.isActive });
                  }}
                >
                  {account.isActive ? t('cat.disable') : t('cat.enable')}
                </button>
              </div>

              {confirmReset && (
                <div style={{ ...ui.card, ...ui.confirmCard }}>
                  <b>{t('cat.resetTitle')}</b>
                  <p style={{ marginTop: 6 }}>{t('cat.resetHint')}</p>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      style={{ ...ui.dangerButton, flex: 1 }}
                      disabled={reset.isPending}
                      onClick={() => reset.mutate()}
                    >
                      {reset.isPending ? t('common.saving') : t('cat.resetConfirm')}
                    </button>
                    <button
                      style={ui.backButton}
                      onClick={() => setConfirmReset(false)}
                    >
                      {t('common.cancel')}
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <p style={{ ...ui.subtle, marginTop: 12 }}>{t('cat.adminOnly')}</p>
          )}
        </>
      )}

      {message && <div style={{ ...ui.error, marginTop: 12 }}>{message}</div>}

      {issued && <TempPassword payload={issued} onDone={() => setIssued(null)} />}
    </section>
  );
}

/**
 * The tiers an admin may hand out, in the order they widen.
 *
 * Written here rather than derived from Object.values(UserRole) so the list
 * has a deliberate ORDER — ADMIN last, at the bottom of a list somebody is
 * scrolling on a phone, rather than first under the thumb.
 */
const ROLE_ORDER: UserRole[] = [
  UserRole.CATECHIST,
  UserRole.OBSERVER,
  UserRole.MANAGER,
  UserRole.ADMIN,
];

function CreateAccountForm({
  person,
  onIssued,
  onCancel,
}: {
  person: CatechistProfilePayload;
  onIssued: (payload: TempPasswordPayload) => void;
  onCancel: () => void;
}) {
  const t = useT();
  const queryClient = useQueryClient();
  const [username, setUsername] = useState('');
  const [role, setRole] = useState<UserRole>(UserRole.CATECHIST);
  const [issues, setIssues] = useState<FieldIssue[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: (dto: { username: string; role: UserRole }) =>
      createAccount(person.personId, dto),
    onSuccess: async (payload) => {
      // The profile is re-fetched so the card switches to the account view;
      // the password itself is handed to the caller and never cached.
      await queryClient.invalidateQueries({
        queryKey: ['catechist', person.personId],
      });
      await queryClient.invalidateQueries({ queryKey: ['catechists'] });
      onIssued(payload);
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
    const parsed = createAccountSchema.safeParse({ username, role });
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
    create.mutate(parsed.data);
  }

  const fieldError = (name: string) =>
    issues.find((i) => i.field === name)?.message;

  return (
    <form onSubmit={submit} style={{ marginTop: 12 }} noValidate>
      <label style={ui.label} htmlFor="new-username">
        {t('cat.accountUsername')}
      </label>
      <input
        id="new-username"
        style={ui.input}
        value={username}
        autoCapitalize="none"
        autoCorrect="off"
        // NOT autoComplete="username": this field names somebody ELSE's
        // account. Letting the browser offer the admin's own login here is
        // how an account gets created under a name that already exists.
        autoComplete="off"
        placeholder={t('cat.usernamePlaceholder')}
        onChange={(e) => setUsername(e.target.value)}
      />
      {fieldError('username') && (
        <div style={ui.error}>{fieldError('username')}</div>
      )}

      <label style={ui.label} htmlFor="new-role">
        {t('cat.accountRole')}
      </label>
      <select
        id="new-role"
        style={ui.input}
        value={role}
        onChange={(e) => setRole(e.target.value as UserRole)}
      >
        {ROLE_ORDER.map((r) => (
          <option key={r} value={r}>
            {t(`role.${r}`)}
          </option>
        ))}
      </select>
      <p style={{ ...ui.subtle, marginTop: 6 }}>{t('cat.passwordGenerated')}</p>

      {message && <div style={{ ...ui.error, marginTop: 12 }}>{message}</div>}

      <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
        <button
          style={{ ...ui.button, marginTop: 0 }}
          type="submit"
          disabled={create.isPending}
        >
          {create.isPending ? t('common.saving') : t('cat.createAccountSubmit')}
        </button>
        <button type="button" style={ui.backButton} onClick={onCancel}>
          {t('common.cancel')}
        </button>
      </div>
    </form>
  );
}

/**
 * THE ONE PLACE A PASSWORD IS EVER SHOWN.
 *
 * It is on screen until the admin dismisses it, deliberately: they are
 * reading it to somebody, or writing it on a slip, and a panel that faded
 * out on a timer would be a panel that has to be regenerated. Dismissing it
 * drops the only copy — the value lives in a mutation result, not in the
 * query cache, so nothing re-renders it later.
 *
 * Rendered as monospace with letters spaced out, because these characters
 * are read ALOUD across a room (the alphabet has no l/1 and no o/0 for the
 * same reason — see CatechistsService).
 */
function TempPassword({
  payload,
  onDone,
}: {
  payload: TempPasswordPayload;
  onDone: () => void;
}) {
  const t = useT();
  return (
    <div style={{ ...ui.card, ...ui.confirmCard }}>
      <b>{t('cat.tempTitle')}</b>
      <p style={{ marginTop: 6 }}>
        {t('cat.tempHint', { username: payload.username })}
      </p>
      <div
        style={{
          padding: '12px 14px',
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
          fontSize: 22,
          fontWeight: 700,
          letterSpacing: 2,
          textAlign: 'center',
          wordBreak: 'break-all',
          background: 'var(--bg-raised)',
          border: '1px solid var(--border-strong)',
          borderRadius: 8,
        }}
      >
        {payload.temporaryPassword}
      </div>
      <p style={{ ...ui.subtle, marginTop: 10 }}>{t('cat.tempOnce')}</p>
      <button style={{ ...ui.button, marginTop: 4 }} onClick={onDone}>
        {t('cat.tempDone')}
      </button>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
//  EDITING THE PERSON
// ─────────────────────────────────────────────────────────────────

function EditForm({
  person,
  onDone,
  onCancel,
}: {
  person: CatechistProfilePayload;
  onDone: () => void;
  onCancel: () => void;
}) {
  const t = useT();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    saintName: person.saintName,
    fullName: person.fullName,
    gender: person.gender,
    level: person.level,
    dateOfBirth: person.dateOfBirth ?? '',
    joinedAt: person.joinedAt ?? '',
    phone: person.phone ?? '',
    status: person.status,
    generalNote: person.generalNote ?? '',
  });
  const [issues, setIssues] = useState<FieldIssue[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((f) => ({ ...f, [key]: value }));
  const fieldError = (name: string) =>
    issues.find((i) => i.field === name)?.message;

  const save = useMutation({
    mutationFn: (patch: UpdateCatechistDto) =>
      updateCatechist(person.personId, patch),
    onSuccess: async (updated) => {
      queryClient.setQueryData(['catechist', person.personId], updated);
      await queryClient.invalidateQueries({ queryKey: ['catechists'] });
      await queryClient.invalidateQueries({ queryKey: ['classes'] });
      onDone();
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

    // Only what actually moved, so the AuditLog entry reads as the fields
    // that changed rather than as the whole record twice.
    const patch: UpdateCatechistDto = {};
    if (form.saintName !== person.saintName) patch.saintName = form.saintName;
    if (form.fullName !== person.fullName) patch.fullName = form.fullName;
    if (form.gender !== person.gender) patch.gender = form.gender;
    if (form.level !== person.level) patch.level = form.level;
    if (form.status !== person.status) patch.status = form.status;
    if (form.dateOfBirth !== (person.dateOfBirth ?? '')) {
      patch.dateOfBirth = form.dateOfBirth || null;
    }
    if (form.joinedAt !== (person.joinedAt ?? '')) {
      patch.joinedAt = form.joinedAt || null;
    }
    if (form.phone !== (person.phone ?? '')) patch.phone = form.phone || null;
    if (form.generalNote !== (person.generalNote ?? '')) {
      patch.generalNote = form.generalNote || null;
    }

    const parsed = updateCatechistSchema.safeParse(patch);
    if (!parsed.success) {
      setIssues(
        parsed.error.issues.map((i) => ({
          field: i.path.join('.'),
          message: i.message,
        })),
      );
      setMessage(Object.keys(patch).length === 0 ? t('cat.noChanges') : null);
      return;
    }
    setIssues([]);
    save.mutate(parsed.data);
  }

  return (
    <form onSubmit={submit} style={ui.card} noValidate>
      <b>{t('cat.editTitle')}</b>

      <PersonFields form={form} set={set} fieldError={fieldError} t={t} />

      {form.level !== person.level && (
        <div style={{ ...ui.banner, ...ui.warnBanner }}>
          {t('cat.levelChangeHint')}
        </div>
      )}

      <label style={ui.label} htmlFor="cat-status">
        {t('cat.f.status')}
      </label>
      <select
        id="cat-status"
        style={ui.input}
        value={form.status}
        onChange={(e) => set('status', e.target.value as PersonStatus)}
      >
        <option value={PersonStatus.ACTIVE}>{t('cat.f.active')}</option>
        <option value={PersonStatus.INACTIVE}>{t('cat.f.inactive')}</option>
      </select>
      {/*
        Said out loud, because it is the one thing on this form people expect
        to do something it does not do. Retiring somebody from the register
        neither closes their login nor ends their class posting — those are
        the two cards below, and both of them have to be done by hand.
      */}
      <p style={{ ...ui.subtle, marginTop: 6 }}>{t('cat.statusHint')}</p>

      <label style={ui.label} htmlFor="cat-note">
        {t('cat.f.note')}
      </label>
      <textarea
        id="cat-note"
        style={{ ...ui.input, minHeight: 88, resize: 'vertical' }}
        value={form.generalNote}
        onChange={(e) => set('generalNote', e.target.value)}
      />

      {message && <div style={{ ...ui.error, marginTop: 14 }}>{message}</div>}

      <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
        <button
          style={{ ...ui.button, marginTop: 0 }}
          type="submit"
          disabled={save.isPending}
        >
          {save.isPending ? t('common.saving') : t('cat.save')}
        </button>
        <button type="button" style={ui.backButton} onClick={onCancel}>
          {t('common.cancel')}
        </button>
      </div>
    </form>
  );
}

/** Label/value pairs — the same two-column reading layout as the student profile. */
function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl
      style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(96px, 34%) 1fr',
        gap: '6px 12px',
        margin: '12px 0 0',
      }}
    >
      {rows.map(([label, value]) => (
        <div key={label} style={{ display: 'contents' }}>
          <dt style={ui.subtle}>{label}</dt>
          <dd style={{ margin: 0 }}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
