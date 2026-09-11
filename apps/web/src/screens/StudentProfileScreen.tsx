import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ATTENDANCE_STATUS_ORDER,
  AttendanceStatus,
  Gender,
  PersonStatus,
  SessionType,
  STUDENT_SACRAMENTS,
  editStudentAttendanceSchema,
  updateStudentSchema,
  type StudentAttendanceRow,
  type StudentContactPayload,
  type StudentProfilePayload,
  type StudentYearRow,
  type UpdateStudentDto,
} from '@benhai/shared';
import { ApiError, type FieldIssue } from '../lib/api';
import {
  archiveStudent,
  assignStudents,
  deleteStudent,
  editStudentAttendance,
  fetchClasses,
  fetchStudent,
  fetchStudentAttendance,
  readContact,
  restoreStudent,
  updateStudent,
  rotateParentCode,
  updateYearNote,
} from '../lib/students-api';
import { formatDate } from '../lib/format';
import { ArrowLeftIcon, HistoryIcon } from '../lib/icons';
import { AppHeader } from '../lib/AppHeader';
import { AttendanceHistorySheet } from '../lib/AttendanceHistory';
import { RosterActions } from '../lib/RosterActions';
import { statusLabel, useT, type MessageKey, type Translate } from '../lib/i18n';
import { STATUS_COLOR, ui } from '../lib/ui';

/**
 * ════════════════════════════════════════════════════════════════
 *  ONE CHILD'S PAGE — ORGANISED BY ACADEMIC YEAR
 * ════════════════════════════════════════════════════════════════
 *
 * The page is short at rest and long only where someone is looking.
 *
 * A child in their fifth year has five years of Sundays behind them — around
 * 250 rows. Rendering them all is not merely long, it buries THIS year, which
 * is what almost every visit is about. So each year is a panel: the current
 * one open, the rest collapsed to a single line, and a past year's attendance
 * is not even FETCHED until someone opens it. On a connection that has to
 * wake a sleeping database (README decision #10), not asking is the feature.
 *
 * READ for everyone who can see this child; WRITE for the academic board.
 * `canEdit` and `canViewContact` come from the server, which resolved them
 * from Enrollment on this request — a component that worked the answer out
 * for itself would be a second implementation of the permission rules, and
 * the one nobody writes a test for.
 */
export function StudentProfileScreen({
  personId,
  onBack,
}: {
  personId: string;
  onBack: () => void;
}) {
  const t = useT();
  const [editing, setEditing] = useState(false);

  const profile = useQuery({
    queryKey: ['student', personId],
    queryFn: () => fetchStudent(personId),
  });

  if (profile.isLoading) {
    return (
      <main className="page">
        <button style={ui.backButton} onClick={onBack}>
          <ArrowLeftIcon />
          {t('common.back')}
        </button>
        <p style={{ marginTop: 16 }}>{t('profile.loading')}</p>
      </main>
    );
  }

  if (profile.isError || !profile.data) {
    const status = profile.error instanceof ApiError ? profile.error.status : 0;
    return (
      <main className="page">
        {/*
          The menu belongs on this branch too. A 403 is not a flicker on the
          way to something else — it is a screen somebody can be left sitting
          on, and leaving them there with only a back button is how a wrong
          permission turns into "the app is stuck".
        */}
        <AppHeader
          title={t('students.title')}
          back={{ label: t('common.back'), onClick: onBack }}
        />
        <div style={{ ...ui.error, marginTop: 16 }}>
          {status === 403
            ? t('profile.forbidden')
            : status === 404
              ? t('profile.notFound')
              : t('profile.loadFailed')}
        </div>
      </main>
    );
  }

  const student = profile.data;

  return (
    <main className="page">
      <AppHeader
        title={student.fullName}
        avatarName={student.fullName}
        back={{ label: t('students.title'), onClick: onBack }}
        subtitle={
          <>
            {student.saintName}
            {student.currentClass
              ? ` · ${student.currentClass.className} (${student.currentClass.divisionName})`
              : ` · ${t('profile.notEnrolledNow')}`}
          </>
        }
      />
      {student.status === PersonStatus.INACTIVE && (
        <div style={{ ...ui.banner, ...ui.warnBanner }}>
          {t('profile.inactive')}
        </div>
      )}

      {editing ? (
        <EditForm
          student={student}
          onDone={() => setEditing(false)}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <>
          <section style={ui.card}>
            <b>{t('profile.personal')}</b>
            <Facts
              rows={[
                [t('profile.f.saintName'), student.saintName],
                [t('profile.f.fullName'), student.fullName],
                [
                  t('profile.f.gender'),
                  student.gender === Gender.MALE
                    ? t('profile.f.male')
                    : t('profile.f.female'),
                ],
                [t('profile.f.dob'), formatDate(student.dateOfBirth)],
                [t('profile.f.code'), student.publicCode],
                [t('profile.f.parent'), student.parentName ?? '—'],
                [t('profile.f.relation'), student.parentRelation ?? '—'],
                /**
                 * The three sacraments, in the card they belong to rather
                 * than a section of their own further down. "Đã rửa tội
                 * chưa?" is asked in the same breath as the child's name and
                 * class — a separate heading made it a place to navigate to.
                 *
                 * "Chưa ghi nhận", never a blank: an empty cell reads as a
                 * screen that failed to load, and here it has to say that
                 * NOBODY HAS WRITTEN IT DOWN, which is a fact about the
                 * parish's records and often the thing being checked.
                 */
                ...STUDENT_SACRAMENTS.map(
                  (type): [string, string] => [
                    t(`sacrament.${type}`),
                    student.sacraments[type]
                      ? formatDate(student.sacraments[type])
                      : t('profile.notRecorded'),
                  ],
                ),
              ]}
            />
            {student.generalNote && (
              <p style={{ marginBottom: 0 }}>
                <span style={ui.subtle}>{t('profile.generalNote')}</span>
                <br />
                {student.generalNote}
              </p>
            )}
            {student.canEdit && (
              <button
                style={{ ...ui.secondaryButton, marginTop: 12 }}
                onClick={() => setEditing(true)}
              >
                {t('profile.editDetails')}
              </button>
            )}
          </section>

          <ContactPanel student={student} />
          <ParentCodePanel student={student} />
        </>
      )}

      <h2 style={{ fontSize: 18, marginTop: 24, marginBottom: 0 }}>
        {t('profile.byYear')}
      </h2>
      <div style={{ ...ui.subtle, marginBottom: 4 }}>
        {t('profile.byYearHint')}
      </div>
      <YearList
        personId={personId}
        studentName={student.fullName}
        years={student.years}
        canEdit={student.canEdit}
      />

      {/*
        ADMIN ONLY, at the BOTTOM, below everything a person came here to
        read. `canManageRoster` is the server's answer — never a role string
        this file decided to interpret.

        Placement is the point: moving a child's class and taking them off the
        register are rare, consequential acts, and putting them next to the
        edit button would sit them beside something people press casually.
      */}
      {student.canManageRoster && (
        <>
          <TransferPanel
            personId={personId}
            currentClassName={student.currentClass?.className ?? null}
            onDone={() => void profile.refetch()}
          />
          <RosterActions
            personName={student.fullName}
            inactive={student.status !== PersonStatus.ACTIVE}
            labels={{
              archive: 'roster.archiveStudent',
              archiveHint: 'roster.archiveStudentHint',
            }}
            busy={profile.isFetching}
            onArchive={(dto) => archiveStudent(personId, dto)}
            onRestore={() => restoreStudent(personId)}
            onDelete={async () => {
              const result = await deleteStudent(personId);
              // The record is gone; staying on its page would show a profile
              // that no longer exists and 404 on the next refetch.
              onBack();
              return result;
            }}
          />
        </>
      )}

    </main>
  );
}

/**
 * CHUYỂN LỚP — one child, from a date.
 *
 * The same endpoint as xếp lớp on the roster screen, with a list of one, so
 * the close-the-old-window / open-the-new-one rule has exactly one
 * implementation and it lives on the server.
 *
 * THE DATE IS THE HALF PEOPLE FORGET. Every roster in this app is resolved as
 * of the session's date, so a move dated today leaves October's sheets
 * untouched, while one backdated to September changes which class the child
 * was in for every Sunday since. Both are legitimate; the hint says which is
 * which rather than the screen picking for them.
 */
function TransferPanel({
  personId,
  currentClassName,
  onDone,
}: {
  personId: string;
  currentClassName: string | null;
  onDone: () => void;
}) {
  const t = useT();
  const classes = useQuery({ queryKey: ['classes'], queryFn: fetchClasses });
  const [open, setOpen] = useState(false);
  const [classGroupId, setClassGroupId] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState(
    new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await assignStudents({
        studentIds: [personId],
        classGroupId,
        effectiveFrom,
      });
      setOpen(false);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section style={ui.card}>
      <b>{t('roster.transfer')}</b>
      <p style={{ ...ui.subtle, marginTop: 4 }}>
        {currentClassName
          ? `${t('roster.transferHint')} (${currentClassName})`
          : t('students.noClass')}
      </p>

      {!open ? (
        <button
          style={{ ...ui.secondaryButton, marginTop: 8 }}
          onClick={() => setOpen(true)}
        >
          {t('roster.transfer')}
        </button>
      ) : (
        <div className="rise">
          <label style={ui.label}>{t('roster.assignClass')}</label>
          <select
            style={ui.input}
            value={classGroupId}
            onChange={(e) => setClassGroupId(e.target.value)}
          >
            <option value="">{t('roster.assignPickClass')}</option>
            {(classes.data ?? []).map((c) => (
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
          <p style={{ ...ui.subtle, marginTop: 6 }}>
            {t('roster.assignFromHint')}
          </p>

          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <button
              style={{ ...ui.button, marginTop: 0, width: 'auto' }}
              disabled={busy || classGroupId === ''}
              onClick={() => void submit()}
            >
              {busy ? t('common.saving') : t('roster.assignGo')}
            </button>
            <button
              style={ui.secondaryButton}
              disabled={busy}
              onClick={() => setOpen(false)}
            >
              {t('common.cancel')}
            </button>
          </div>

          {error && <div style={ui.error}>{error}</div>}
        </div>
      )}
    </section>
  );
}

// ───────────────────────────────────────────────────────────────
//  THE YEARS
// ───────────────────────────────────────────────────────────────

/**
 * Newest year first, current one open.
 *
 * A year the child sat out has NO enrolment row — that is the schema's
 * design, not an omission (see Enrollment). Naming the gap between two
 * panels is this screen's job; without it, "2027-2028" simply missing reads
 * as a bug rather than as a year off.
 */
function YearList({
  personId,
  studentName,
  years,
  canEdit,
}: {
  personId: string;
  /** Only for titling the edit-history panel — the page is already this child. */
  studentName: string;
  years: StudentYearRow[];
  canEdit: boolean;
}) {
  const t = useT();
  /**
   * Which panels are open, keyed by year id. Held HERE and not inside each
   * panel so that opening one does not re-mount the others and throw away
   * attendance they had already fetched.
   */
  const [open, setOpen] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(
      years.filter((y) => y.isCurrent).map((y) => [y.academicYearId, true]),
    ),
  );

  if (years.length === 0) {
    return (
      <section style={ui.card}>
        <p style={{ ...ui.subtle, margin: 0 }}>{t('profile.noYears')}</p>
      </section>
    );
  }

  return (
    <>
      {years.map((year, index) => {
        const next = years[index + 1];
        const gap = next
          ? describeGap(next.academicYearName, year.academicYearName, t)
          : null;
        return (
          <div key={year.enrollmentId}>
            <YearPanel
              personId={personId}
              studentName={studentName}
              year={year}
              canEdit={canEdit}
              isOpen={open[year.academicYearId] ?? false}
              onToggle={() =>
                setOpen((o) => ({
                  ...o,
                  [year.academicYearId]: !o[year.academicYearId],
                }))
              }
            />
            {gap && (
              <div style={{ ...ui.subtle, padding: '6px 10px' }}>{gap}</div>
            )}
          </div>
        );
      })}
    </>
  );
}

function YearPanel({
  personId,
  studentName,
  year,
  canEdit,
  isOpen,
  onToggle,
}: {
  personId: string;
  studentName: string;
  year: StudentYearRow;
  canEdit: boolean;
  isOpen: boolean;
  onToggle: () => void;
}) {
  const t = useT();
  return (
    <section style={{ ...ui.card, padding: 0, overflow: 'hidden' }}>
      <button
        style={{
          ...ui.row,
          minHeight: 60,
          padding: '12px 14px',
          borderBottom: isOpen ? '1px solid var(--divider)' : 0,
          background: isOpen ? 'var(--bg-sunken)' : 'transparent',
        }}
        aria-expanded={isOpen}
        onClick={onToggle}
      >
        <span
          aria-hidden
          style={{
            width: 18,
            flexShrink: 0,
            color: 'var(--fg-muted)',
            // A rotating caret rather than +/−: it reads as "there is more
            // below" even to someone who has never used this app before.
            transform: isOpen ? 'rotate(90deg)' : 'none',
            transition: 'transform 120ms',
          }}
        >
          ▶
        </span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <b>{year.academicYearName}</b>
          {year.isCurrent && (
            <span style={{ ...ui.subtle, marginLeft: 8 }}>
              · {t('profile.currentYear')}
            </span>
          )}
          <div style={ui.subtle}>
            {year.className ?? t('profile.noClassYet')}
            {year.divisionName ? ` · ${year.divisionName}` : ''}
            {` · ${enrollmentLabel(year.status, t)}`}
          </div>
        </span>
        {/* A collapsed panel still says whether there is a note to find. */}
        {year.noteForYear && !isOpen && (
          <span style={{ ...ui.subtle, flexShrink: 0 }}>
            {t('profile.hasNote')}
          </span>
        )}
      </button>

      {isOpen && (
        <div style={{ padding: 14 }}>
          <YearNote personId={personId} year={year} canEdit={canEdit} />
          <AttendanceForYear
            personId={personId}
            studentName={studentName}
            academicYearId={year.academicYearId}
          />
        </div>
      )}
    </section>
  );
}

/**
 * The teacher's assessment for the year — one per year, not one per Sunday.
 *
 * Per session it would only ever be written by whoever happened to be looking
 * at that session, and almost nobody is. "How did this child do this year" is
 * the thing worth writing down and the thing a parent asks about, so it lives
 * on the enrolment, where the academic year is already part of the key.
 */
function YearNote({
  personId,
  year,
  canEdit,
}: {
  personId: string;
  year: StudentYearRow;
  canEdit: boolean;
}) {
  const t = useT();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(year.noteForYear ?? '');
  const [isPublic, setIsPublic] = useState(year.noteForYearPublic);

  const save = useMutation({
    mutationFn: () =>
      updateYearNote(personId, year.enrollmentId, {
        noteForYear: text.trim() || null,
        noteForYearPublic: isPublic,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['student', personId] });
      setEditing(false);
    },
  });

  if (!editing) {
    return (
      <div style={{ marginBottom: 16 }}>
        <b style={{ fontSize: 15 }}>{t('profile.yearNote')}</b>
        <p style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap' }}>
          {year.noteForYear ?? (
            <span style={ui.subtle}>{t('profile.noYearNote')}</span>
          )}
        </p>
        {/*
          SHOWN WHILE READING, not only while editing. Somebody opening this
          note next March to see what was written last year has to be able to
          tell, without clicking anything, that the family has already read
          it — that changes both what they write next and whether they
          mention it at a parents' meeting.
        */}
        {year.noteForYear && year.noteForYearPublic && (
          <div style={{ ...ui.subtle, marginTop: 6 }}>
            👁 {t('profile.noteIsPublic')}
          </div>
        )}
        {canEdit && (
          <button
            style={{ ...ui.secondaryButton, marginTop: 8 }}
            onClick={() => {
              setText(year.noteForYear ?? '');
              setIsPublic(year.noteForYearPublic);
              setEditing(true);
            }}
          >
            {year.noteForYear ? t('profile.editNote') : t('profile.writeNote')}
          </button>
        )}
      </div>
    );
  }

  return (
    <div style={{ marginBottom: 16 }}>
      <label style={{ ...ui.label, marginTop: 0 }} htmlFor={`note-${year.enrollmentId}`}>
        {t('profile.yearNoteFor', { year: year.academicYearName })}
      </label>
      <textarea
        id={`note-${year.enrollmentId}`}
        style={{ ...ui.input, minHeight: 100 }}
        value={text}
        placeholder={t('profile.notePlaceholder')}
        onChange={(e) => setText(e.target.value)}
      />
      {/*
        ════════════════════════════════════════════════════════════
         THE ONE PLACE A NOTE BECOMES PUBLIC
        ════════════════════════════════════════════════════════════

        Directly under the textarea, and worded as a statement of fact
        rather than as a setting name. A catechist writes "hay nói chuyện,
        đã nhắc ba lần" in the register's own voice — to whoever teaches
        this child next year — and the difference between that and a
        sentence written for a family to read is the entire point of the
        box. It has to be answerable while the words are still on screen,
        not in a settings page nobody visits.

        Disabled with no text: a note that does not exist cannot be
        published, and the server enforces the same rule rather than
        trusting this (see StudentsService.updateYearNote).
      */}
      <label
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          gap: 8,
          marginTop: 10,
          cursor: text.trim() ? 'pointer' : 'default',
          opacity: text.trim() ? 1 : 0.5,
        }}
      >
        <input
          type="checkbox"
          style={{ marginTop: 3, flexShrink: 0 }}
          checked={isPublic && Boolean(text.trim())}
          disabled={!text.trim()}
          onChange={(e) => setIsPublic(e.target.checked)}
        />
        <span>
          {t('profile.publishNote')}
          <span style={{ ...ui.subtle, display: 'block' }}>
            {t('profile.publishNoteHint')}
          </span>
        </span>
      </label>

      {save.isError && (
        <div style={ui.error}>
          {save.error instanceof Error
            ? save.error.message
            : t('common.saveFailed')}
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <button
          style={{ ...ui.button, marginTop: 0, width: 'auto' }}
          disabled={save.isPending}
          onClick={() => save.mutate()}
        >
          {save.isPending ? t('common.saving') : t('profile.saveNote')}
        </button>
        <button
          style={ui.secondaryButton}
          disabled={save.isPending}
          onClick={() => setEditing(false)}
        >
          {t('common.cancel')}
        </button>
      </div>
    </div>
  );
}

// ───────────────────────────────────────────────────────────────
//  ATTENDANCE WITHIN ONE YEAR
// ───────────────────────────────────────────────────────────────

function AttendanceForYear({
  personId,
  studentName,
  academicYearId,
}: {
  personId: string;
  studentName: string;
  academicYearId: string;
}) {
  const t = useT();
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);

  // Only fetched because the panel is open — see the note at the top of the
  // file. React Query keeps it after a collapse, so re-opening is instant.
  const history = useQuery({
    queryKey: ['student-attendance', personId, academicYearId],
    queryFn: () => fetchStudentAttendance(personId, academicYearId),
  });

  if (history.isLoading) {
    return <p style={ui.subtle}>{t('profile.loadingAttendance')}</p>;
  }
  if (!history.data) {
    return <div style={ui.error}>{t('profile.attendanceFailed')}</div>;
  }

  const { rows, score, canEdit } = history.data;

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <b style={{ flex: 1, fontSize: 15 }}>{t('profile.attendance')}</b>
        {/*
          THE TRAIL, beside the register it is about — and offered to whoever
          can read this profile at all, not only to the people who may edit
          it. See AttendanceHistorySheet: the catechist who cannot make an
          override is the one a parent asks about it.
        */}
        <button
          style={{
            ...ui.linkButton,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            textDecoration: 'none',
          }}
          onClick={() => setHistoryOpen(true)}
        >
          <HistoryIcon size={16} />
          {t('audit.button')}
        </button>
      </div>

      {historyOpen && (
        <AttendanceHistorySheet
          studentId={personId}
          studentName={studentName}
          onClose={() => setHistoryOpen(false)}
        />
      )}

      <div style={{ ...ui.banner, ...ui.neutralBanner }}>
        {t('profile.scoreLabel')} <b>{score.scaledScore}</b> ·{' '}
        {t('profile.scoreDetail', {
          earned: score.earnedPoints,
          max: score.maxPoints,
          sessions: score.sessionCount,
        })}
      </div>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', ...ui.subtle }}>
        {ATTENDANCE_STATUS_ORDER.map((s) => (
          <span key={s}>
            {t(`status.${s}`)}: <b>{score.breakdown[s]}</b>
          </span>
        ))}
      </div>

      <div style={{ marginTop: 10 }}>
        {rows.length === 0 && (
          <p style={ui.subtle}>{t('profile.noSessions')}</p>
        )}
        {rows.map((row) => (
          <AttendanceRow
            key={row.sessionId}
            personId={personId}
            academicYearId={academicYearId}
            row={row}
            canEdit={canEdit}
            isOpen={openRow === row.sessionId}
            onToggle={() =>
              setOpenRow(openRow === row.sessionId ? null : row.sessionId)
            }
          />
        ))}
      </div>
    </>
  );
}

function AttendanceRow({
  personId,
  academicYearId,
  row,
  canEdit,
  isOpen,
  onToggle,
}: {
  personId: string;
  academicYearId: string;
  row: StudentAttendanceRow;
  canEdit: boolean;
  isOpen: boolean;
  onToggle: () => void;
}) {
  const t = useT();
  const cancelled = row.sessionType === SessionType.CANCELLED;
  /*
    `colour` is already guarded with `?.` below, but the LABEL was not: a
    status this build does not recognise looked up a dictionary key that is
    not there and rendered an empty tag — a coloured pill with no word in it,
    where a child's attendance should be. statusLabel() shows the raw code
    instead, which is at least readable and diagnosable.
  */
  const colour = row.status ? STATUS_COLOR[row.status] : null;

  const label = cancelled
    ? t('profile.holiday')
    : row.status
      ? statusLabel(t, row.status)
      : t('profile.notMarked');

  return (
    <>
      <button
        style={{ ...ui.row, cursor: canEdit && !cancelled ? 'pointer' : 'default' }}
        disabled={!canEdit || cancelled}
        onClick={onToggle}
      >
        <span style={{ flex: 1, minWidth: 0 }}>
          <b>{formatDate(row.date)}</b>
          <div style={ui.subtle}>
            {row.title ?? t('profile.session')}
            {!row.scorable && !cancelled ? ` · ${t('profile.outsideTerm')}` : ''}
            {row.note ? ` · ${row.note}` : ''}
          </div>
        </span>
        <span
          style={{
            ...ui.statusTag,
            /*
              A session with NO record at all is not one of the four
              statuses and must not borrow one of their colours. Amber, the
              same family as "chưa đồng bộ": nothing is wrong, something is
              simply not written down yet.
            */
            background: colour?.bg ?? 'var(--warn-bg)',
            color: colour?.fg ?? 'var(--warn-fg)',
            borderColor: colour?.border ?? 'var(--warn-border)',
          }}
        >
          {label}
        </span>
      </button>

      {isOpen && (
        <AttendanceEditor
          personId={personId}
          academicYearId={academicYearId}
          row={row}
          onDone={onToggle}
        />
      )}
    </>
  );
}

/**
 * Editing one Sunday: the status, and — if it needs one — why an
 * administrator is reaching in.
 *
 * No reason-for-lateness box — that concept is gone (see AttendanceStatus) —
 * and no per-session note either: what happened that day was written by
 * whoever was in the room, and the assessment of the child belongs to the
 * year, in the panel above this one.
 *
 * THE AUDIT ENTRY is written on every edit, including on a sheet that is
 * still OPEN: reaching into a class from outside its own screen is an
 * administrative act every time. The SENTENCE beside it is optional, exactly
 * as it is on the attendance screen — one correction reached from two places
 * must not ask for two different things — and the trail is now readable in
 * the app by everyone who can see the child (see AttendanceHistorySheet).
 */
function AttendanceEditor({
  personId,
  academicYearId,
  row,
  onDone,
}: {
  personId: string;
  academicYearId: string;
  row: StudentAttendanceRow;
  onDone: () => void;
}) {
  const t = useT();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<AttendanceStatus>(
    row.status ?? AttendanceStatus.ABSENT,
  );
  const [reason, setReason] = useState('');
  const [issues, setIssues] = useState<FieldIssue[]>([]);

  const save = useMutation({
    mutationFn: () =>
      editStudentAttendance(row.sessionId, personId, {
        status,
        // Empty means "no sentence", not an empty sentence — the AuditLog
        // row is written either way (see overrideAttendanceSchema).
        reason: reason.trim() || null,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ['student-attendance', personId, academicYearId],
      });
      onDone();
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    // Validated with the SAME schema the server uses. The server validates
    // again — a client check is a convenience, never a control.
    const parsed = editStudentAttendanceSchema.safeParse({
      status,
      reason: reason.trim(),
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
    save.mutate();
  }

  return (
    <form
      onSubmit={submit}
      style={{
        background: 'var(--bg-sunken)',
        border: '1px solid var(--border)',
        borderRadius: 8,
        padding: 12,
        marginBottom: 8,
      }}
    >
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {ATTENDANCE_STATUS_ORDER.map((s) => {
          const colour = STATUS_COLOR[s];
          const active = s === status;
          return (
            <button
              key={s}
              type="button"
              style={{
                ...ui.chip,
                background: active ? colour.bg : 'var(--bg-raised)',
                color: active ? colour.fg : 'var(--fg-soft)',
                borderColor: active ? colour.border : 'var(--border-strong)',
                outline: active ? `2px solid ${colour.fg}` : 'none',
              }}
              onClick={() => setStatus(s)}
            >
              {t(`status.${s}`)}
            </button>
          );
        })}
      </div>

      <label style={ui.label} htmlFor={`reason-${row.sessionId}`}>
        {t('profile.editReason')}{' '}
        <span style={ui.subtle}>{t('att.override.reasonOptional')}</span>
      </label>
      <input
        id={`reason-${row.sessionId}`}
        style={ui.input}
        value={reason}
        placeholder={t('profile.editReasonPlaceholder')}
        onChange={(e) => setReason(e.target.value)}
      />
      {issues.map((i) => (
        <div key={i.field} style={ui.error}>
          {i.message}
        </div>
      ))}
      {save.isError && (
        <div style={ui.error}>
          {save.error instanceof Error
            ? save.error.message
            : t('common.saveFailed')}
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <button
          style={{ ...ui.button, marginTop: 0, width: 'auto' }}
          disabled={save.isPending}
        >
          {save.isPending ? t('common.saving') : t('profile.saveChange')}
        </button>
        <button
          type="button"
          style={ui.secondaryButton}
          disabled={save.isPending}
          onClick={onDone}
        >
          {t('common.cancel')}
        </button>
      </div>
    </form>
  );
}

// ───────────────────────────────────────────────────────────────
//  THE PARENT PHONE
// ───────────────────────────────────────────────────────────────

/**
 * Two paths, and the screen is honest about which one it is on.
 *
 * In scope: one tap. Out of scope ("break glass"): a reason box, and the
 * warning that the read is filed against the reader's name and reported to
 * the academic board. Nobody should discover the logging afterwards — the
 * point of it is deterrence and accountability, and a silent log achieves
 * neither.
 */
/**
 * ════════════════════════════════════════════════════════════════
 *  THE PARENT'S LOOKUP CODE, AND THE LINK BUILT FROM IT
 * ════════════════════════════════════════════════════════════════
 *
 * Shown to whoever may already read the family's phone number — the child's
 * own catechist and the academic board — because those are the people who
 * hand the slip over. Rotation is one step stricter (ADMIN/MANAGER), since
 * it silently kills a slip that may already be on a fridge door.
 *
 * THE LINK IS SPELLED OUT IN FULL, not hidden behind a copy button alone.
 * Half the time it will be read aloud down a phone or typed into Zalo by
 * somebody looking at this screen on a laptop, and a button that quietly
 * failed on an insecure origin would leave them with nothing to read.
 */
function ParentCodePanel({ student }: { student: StudentProfilePayload }) {
  const t = useT();
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);

  // Rendered for nobody else. `parentCode` is null in the payload for those
  // callers anyway — this is the display half of the same decision, so the
  // section does not appear as an empty card to a catechist from another
  // class.
  if (!student.canViewContact) return null;

  const link = student.parentCode
    ? `${window.location.origin}/ph/${student.parentCode}`
    : null;

  return (
    <section style={ui.card}>
      <b>{t('profile.parentCode')}</b>
      <div style={{ ...ui.subtle, marginTop: 4 }}>
        {t('profile.parentCodeHint')}
      </div>

      {link ? (
        <>
          <div
            style={{
              marginTop: 10,
              padding: 10,
              background: 'var(--bg-sunken)',
              border: '1px solid var(--border)',
              borderRadius: 8,
              // Long, unbreakable, and on a phone. Without this it pushes the
              // whole card sideways and the page scrolls horizontally.
              wordBreak: 'break-all',
              fontFamily: 'ui-monospace, monospace',
              fontSize: 13,
            }}
          >
            {link}
          </div>
          <div style={{ marginTop: 6, fontFamily: 'ui-monospace, monospace' }}>
            {student.parentCode}
          </div>
        </>
      ) : (
        <p style={{ ...ui.subtle, marginTop: 10, marginBottom: 0 }}>
          {t('profile.parentCodeNone')}
        </p>
      )}

      {student.canEdit &&
        (confirming ? (
          <div style={{ ...ui.confirmCard, marginTop: 12 }}>
            <p style={{ margin: 0 }}>{t('profile.rotateParentCodeConfirm')}</p>
            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <button
                style={{ ...ui.button, marginTop: 0, width: 'auto' }}
                onClick={() => {
                  void rotateParentCode(student.personId)
                    .then(() =>
                      queryClient.invalidateQueries({
                        queryKey: ['student', student.personId],
                      }),
                    )
                    .finally(() => setConfirming(false));
                }}
              >
                {t('profile.rotateParentCode')}
              </button>
              <button
                style={ui.secondaryButton}
                onClick={() => setConfirming(false)}
              >
                {t('common.cancel')}
              </button>
            </div>
          </div>
        ) : (
          <button
            style={{ ...ui.secondaryButton, marginTop: 12 }}
            onClick={() => setConfirming(true)}
          >
            {t('profile.rotateParentCode')}
          </button>
        ))}
    </section>
  );
}

function ContactPanel({ student }: { student: StudentProfilePayload }) {
  const t = useT();
  const [contact, setContact] = useState<StudentContactPayload | null>(null);
  const [needsReason, setNeedsReason] = useState(!student.canViewContact);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!student.hasParentPhone && !student.hasMedicalNote) {
    return (
      <section style={ui.card}>
        <b>{t('profile.contact')}</b>
        <p style={{ ...ui.subtle, marginBottom: 0 }}>
          {t('profile.noPhoneOnFile')}
        </p>
      </section>
    );
  }

  async function reveal() {
    setBusy(true);
    setError(null);
    try {
      const data = await readContact(
        student.personId,
        needsReason ? reason : null,
      );
      setContact(data);
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) {
        // The server decides who is in scope; a 403 here means this reader is
        // not, whatever the profile payload suggested.
        setNeedsReason(true);
        setError(e.message);
      } else {
        setError(e instanceof Error ? e.message : t('profile.readFailed'));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section style={ui.card}>
      <b>{t('profile.contact')}</b>

      {contact ? (
        <>
          <Facts
            rows={[
              [t('profile.f.parent'), contact.parentName ?? '—'],
              [t('profile.f.phone'), contact.parentPhone ?? '—'],
              [t('profile.f.altPhone'), contact.altParentPhone ?? '—'],
              [t('profile.f.medical'), contact.medicalNote ?? '—'],
            ]}
          />
          <div
            style={{
              ...ui.banner,
              ...(contact.outOfScope ? ui.dangerBanner : ui.neutralBanner),
            }}
          >
            {contact.outOfScope
              ? t('profile.viewLoggedOutOfScope')
              : t('profile.viewLogged')}
          </div>
        </>
      ) : (
        <>
          <p style={{ ...ui.subtle, marginTop: 4 }}>{t('profile.contactHidden')}</p>
          {needsReason && (
            <>
              <div style={{ ...ui.banner, ...ui.dangerBanner }}>
                {t('profile.outOfScopeWarn')}
              </div>
              <input
                style={ui.input}
                value={reason}
                placeholder={t('profile.reasonPlaceholder')}
                onChange={(e) => setReason(e.target.value)}
              />
            </>
          )}
          {error && <div style={ui.error}>{error}</div>}
          <button
            style={{ ...ui.secondaryButton, marginTop: 12 }}
            disabled={busy || (needsReason && reason.trim().length < 5)}
            onClick={() => void reveal()}
          >
            {busy ? t('profile.revealing') : t('profile.reveal')}
          </button>
        </>
      )}
    </section>
  );
}

// ───────────────────────────────────────────────────────────────
//  EDITING THE CHILD'S OWN DETAILS
// ───────────────────────────────────────────────────────────────

/**
 * Sends ONLY the fields that actually changed.
 *
 * The two sensitive fields start empty and are sent only when something is
 * typed: their current values were never delivered to this screen (that is
 * the whole point of the contact endpoint), so a form that submitted them as
 * rendered would blank a parent's phone number every time anyone corrected a
 * spelling.
 */
function EditForm({
  student,
  onDone,
  onCancel,
}: {
  student: StudentProfilePayload;
  onDone: () => void;
  onCancel: () => void;
}) {
  const t = useT();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    saintName: student.saintName,
    fullName: student.fullName,
    gender: student.gender,
    dateOfBirth: student.dateOfBirth ?? '',
    status: student.status,
    generalNote: student.generalNote ?? '',
    parentName: student.parentName ?? '',
    parentRelation: student.parentRelation ?? '',
    parentPhone: '',
    medicalNote: '',
    // '' means "chưa ghi nhận" in the form; it is sent as null.
    BAPTISM: student.sacraments.BAPTISM ?? '',
    FIRST_COMMUNION: student.sacraments.FIRST_COMMUNION ?? '',
    CONFIRMATION: student.sacraments.CONFIRMATION ?? '',
  });
  const [issues, setIssues] = useState<FieldIssue[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const fieldError = (name: string) =>
    issues.find((i) => i.field === name)?.message;

  const save = useMutation({
    mutationFn: (patch: UpdateStudentDto) => updateStudent(student.personId, patch),
    onSuccess: async (updated) => {
      queryClient.setQueryData(['student', student.personId], updated);
      await queryClient.invalidateQueries({ queryKey: ['students'] });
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

    const patch: UpdateStudentDto = {};
    if (form.saintName !== student.saintName) patch.saintName = form.saintName;
    if (form.fullName !== student.fullName) patch.fullName = form.fullName;
    if (form.gender !== student.gender) patch.gender = form.gender;
    if (form.status !== student.status) patch.status = form.status;
    if (form.dateOfBirth !== (student.dateOfBirth ?? '')) {
      patch.dateOfBirth = form.dateOfBirth || null;
    }
    if (form.generalNote !== (student.generalNote ?? '')) {
      patch.generalNote = form.generalNote || null;
    }
    if (form.parentName !== (student.parentName ?? '')) {
      patch.parentName = form.parentName || null;
    }
    if (form.parentRelation !== (student.parentRelation ?? '')) {
      patch.parentRelation = form.parentRelation || null;
    }
    // Empty means "leave alone", NOT "erase" — see the note above.
    if (form.parentPhone.trim()) patch.parentPhone = form.parentPhone.trim();
    if (form.medicalNote.trim()) patch.medicalNote = form.medicalNote.trim();

    /**
     * Sacraments are the opposite: an emptied field IS a clearing, and goes
     * up as null. These three are shown on the card in full, so a blank one
     * means whoever is editing looked at a date and deleted it — unlike the
     * phone, whose current value this screen has never been told.
     */
    const sacraments: NonNullable<UpdateStudentDto['sacraments']> = {};
    for (const type of STUDENT_SACRAMENTS) {
      const next = form[type] || null;
      if (next !== (student.sacraments[type] ?? null)) sacraments[type] = next;
    }
    if (Object.keys(sacraments).length > 0) patch.sacraments = sacraments;

    const parsed = updateStudentSchema.safeParse(patch);
    if (!parsed.success) {
      setIssues(
        parsed.error.issues.map((i) => ({
          field: i.path.join('.'),
          message: i.message,
        })),
      );
      setMessage(
        Object.keys(patch).length === 0 ? t('profile.noChanges') : null,
      );
      return;
    }
    setIssues([]);
    save.mutate(parsed.data);
  }

  return (
    <form onSubmit={submit} style={ui.card} noValidate>
      <b>{t('profile.editTitle')}</b>

      <label style={ui.label} htmlFor="saintName">
        {t('profile.f.saintName')}
      </label>
      <input
        id="saintName"
        style={ui.input}
        value={form.saintName}
        onChange={(e) => set('saintName', e.target.value)}
      />
      {fieldError('saintName') && <div style={ui.error}>{fieldError('saintName')}</div>}

      <label style={ui.label} htmlFor="fullName">
        {t('profile.f.fullName')}
      </label>
      <input
        id="fullName"
        style={ui.input}
        value={form.fullName}
        onChange={(e) => set('fullName', e.target.value)}
      />
      {fieldError('fullName') && <div style={ui.error}>{fieldError('fullName')}</div>}

      <label style={ui.label} htmlFor="gender">
        {t('profile.f.gender')}
      </label>
      <select
        id="gender"
        style={ui.input}
        value={form.gender}
        onChange={(e) => set('gender', e.target.value as Gender)}
      >
        <option value={Gender.MALE}>{t('profile.f.male')}</option>
        <option value={Gender.FEMALE}>{t('profile.f.female')}</option>
      </select>

      <label style={ui.label} htmlFor="dateOfBirth">
        {t('profile.f.dob')}
      </label>
      <input
        id="dateOfBirth"
        type="date"
        style={ui.input}
        value={form.dateOfBirth}
        onChange={(e) => set('dateOfBirth', e.target.value)}
      />
      {fieldError('dateOfBirth') && (
        <div style={ui.error}>{fieldError('dateOfBirth')}</div>
      )}

      <label style={ui.label} htmlFor="status">
        {t('profile.f.status')}
      </label>
      <select
        id="status"
        style={ui.input}
        value={form.status}
        onChange={(e) => set('status', e.target.value as PersonStatus)}
      >
        <option value={PersonStatus.ACTIVE}>{t('profile.f.active')}</option>
        <option value={PersonStatus.INACTIVE}>{t('profile.f.inactive')}</option>
      </select>

      <label style={ui.label} htmlFor="parentName">
        {t('profile.f.parentName')}
      </label>
      <input
        id="parentName"
        style={ui.input}
        value={form.parentName}
        onChange={(e) => set('parentName', e.target.value)}
      />

      <label style={ui.label} htmlFor="parentRelation">
        {t('profile.f.relation')}
      </label>
      <input
        id="parentRelation"
        style={ui.input}
        value={form.parentRelation}
        placeholder={t('profile.relationPlaceholder')}
        onChange={(e) => set('parentRelation', e.target.value)}
      />

      <label style={ui.label} htmlFor="parentPhone">
        {t('profile.f.parentPhone')}
      </label>
      <input
        id="parentPhone"
        style={ui.input}
        inputMode="tel"
        value={form.parentPhone}
        placeholder={t('profile.keepPhone')}
        onChange={(e) => set('parentPhone', e.target.value)}
      />

      <label style={ui.label} htmlFor="medicalNote">
        {t('profile.f.medical')}
      </label>
      <input
        id="medicalNote"
        style={ui.input}
        value={form.medicalNote}
        placeholder={t('profile.keepValue')}
        onChange={(e) => set('medicalNote', e.target.value)}
      />

      {STUDENT_SACRAMENTS.map((type) => (
        <div key={type}>
          <label style={ui.label} htmlFor={type}>
            {t(`sacrament.${type}`)}
          </label>
          <input
            id={type}
            type="date"
            style={ui.input}
            value={form[type]}
            onChange={(e) => set(type, e.target.value)}
          />
          {fieldError(`sacraments.${type}`) && (
            <div style={ui.error}>{fieldError(`sacraments.${type}`)}</div>
          )}
        </div>
      ))}

      <label style={ui.label} htmlFor="generalNote">
        {t('profile.generalNote')}
      </label>
      <textarea
        id="generalNote"
        style={{ ...ui.input, minHeight: 80 }}
        value={form.generalNote}
        onChange={(e) => set('generalNote', e.target.value)}
      />

      {message && <div style={{ ...ui.error, marginTop: 12 }}>{message}</div>}

      <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
        <button
          style={{ ...ui.button, marginTop: 0, width: 'auto' }}
          disabled={save.isPending}
        >
          {save.isPending ? t('common.saving') : t('profile.save')}
        </button>
        <button
          type="button"
          style={ui.secondaryButton}
          disabled={save.isPending}
          onClick={onCancel}
        >
          {t('common.cancel')}
        </button>
      </div>
    </form>
  );
}

// ───────────────────────────────────────────────────────────────
//  SMALL PIECES
// ───────────────────────────────────────────────────────────────

/**
 * The enrolment state as a DICTIONARY KEY rather than a Vietnamese word.
 * The five values arrive from the server as codes; an unrecognised one falls
 * back to the code itself, which is ugly on purpose — it says "the server
 * sent something this build does not know about" instead of quietly
 * inventing a status.
 */
const ENROLLMENT_KEYS: Record<string, MessageKey> = {
  ENROLLED: 'enrollment.ENROLLED',
  COMPLETED: 'enrollment.COMPLETED',
  RETAINED: 'enrollment.RETAINED',
  DROPPED_OUT: 'enrollment.DROPPED_OUT',
  TRANSFERRED_OUT: 'enrollment.TRANSFERRED_OUT',
};

function enrollmentLabel(status: string, t: Translate): string {
  const key = ENROLLMENT_KEYS[status];
  return key ? t(key) : status;
}

/**
 * Names the years between two enrolments. Works off the "2025-2026" naming
 * convention and says nothing when the names do not parse — inventing a gap
 * from a name it did not understand would be worse than staying quiet.
 */
function describeGap(
  earlier: string,
  later: string,
  t: Translate,
): string | null {
  const endOfEarlier = Number(earlier.split('-')[1]);
  const startOfLater = Number(later.split('-')[0]);
  if (!Number.isFinite(endOfEarlier) || !Number.isFinite(startOfLater)) return null;
  if (startOfLater <= endOfEarlier) return null;
  return t('profile.gapYears', { from: endOfEarlier, to: startOfLater });
}

function Facts({ rows }: { rows: [string, string][] }) {
  return (
    <dl style={{ margin: '8px 0 0', display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '4px 12px' }}>
      {rows.map(([label, value]) => (
        <div key={label} style={{ display: 'contents' }}>
          <dt style={{ ...ui.subtle, whiteSpace: 'nowrap' }}>{label}</dt>
          <dd style={{ margin: 0 }}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

