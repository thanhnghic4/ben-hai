import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AttendanceStatus,
  ParentAttendanceRow,
  ParentPortalPayload,
  ParentYearRow,
} from '@benhai/shared';
import { formatDate } from '../lib/format';
import { statusColor, ui } from '../lib/ui';
import {
  ParentApiError,
  closeSession,
  fetchPortal,
  openSession,
} from './parent-api';
import { BackButton } from '../lib/buttons/BackButton';

/**
 * ════════════════════════════════════════════════════════════════
 *  THE PARENT PORTAL — ONE SCREEN, NO ACCOUNT, NO ROUTER
 * ════════════════════════════════════════════════════════════════
 *
 * WHY THERE IS NO react-router HERE EITHER. The catechist app's reason (see
 * nav.tsx) does not apply — nothing on this page holds unsaved work — but
 * the outcome is the same, because there is exactly one path to read and it
 * is read exactly once, at boot. `/ph/<code>` arrives from the QR on the
 * slip; everything after that is a state change, not a navigation. A router
 * would be a dependency, a bundle, and an abstraction over a single
 * `pathname.split('/')`.
 *
 * VIETNAMESE IS HARDCODED, with no i18n provider. The catechist app carries
 * two languages for a real reason — a visiting seminarian may have to use
 * it. Nobody visits a parish to read one child's attendance record; every
 * single person who opens this page is that child's family.
 */

const STATUS_LABEL: Record<AttendanceStatus, string> = {
  PRESENT: 'Có mặt',
  LATE: 'Đi trễ',
  ABSENT_EXCUSED: 'Vắng có phép',
  ABSENT: 'Vắng',
};

/**
 * Pull the code out of `/ph/<code>` and take it out of the address bar.
 *
 * THE replaceState IS THE SECURITY-RELEVANT HALF. The realistic way this
 * link leaks is not an attacker guessing 95 bits of nanoid; it is a parent
 * copying what is in the address bar into a class Zalo group so another
 * parent can "see how it looks". After this runs there is nothing in the URL
 * to copy, while the printed QR keeps working forever — it lands here again
 * and spends the code again.
 *
 * It runs BEFORE the exchange request, not after. A failed request must not
 * leave the credential sitting in the bar of a page showing an error, where
 * it will be screenshotted and sent to whoever administers the system.
 */
function takeCodeFromUrl(): string | null {
  const match = window.location.pathname.match(/^\/ph\/(.+)$/);
  if (!match) return null;

  const code = decodeURIComponent(match[1]);
  window.history.replaceState(null, '', '/ph');
  return code;
}

/**
 * READ ONCE, AT MODULE LOAD — deliberately outside React.
 *
 * This function DESTROYS what it reads: the second call returns null because
 * the first already rewrote the URL. Calling it from inside an effect made
 * the boot sequence non-idempotent, and StrictMode found it immediately —
 * the first pass exchanged the code while the second, seeing an empty URL,
 * asked for the portal with no cookie yet and got a 401. Whichever response
 * landed last decided the screen, so roughly half the time a parent with a
 * perfectly good code was shown the "nhập mã" form.
 *
 * StrictMode's double-invoke is development-only, but the race is not: it is
 * a side effect in a place React is free to run twice. Hoisting the read to
 * module scope makes it happen exactly once per page load, which is what it
 * describes.
 */
const INITIAL_CODE = takeCodeFromUrl();

type Phase =
  | { name: 'loading' }
  /** No usable cookie: the code is typed in from the slip by hand. */
  | { name: 'code'; error: string | null }
  | { name: 'ready'; data: ParentPortalPayload }
  | { name: 'error'; message: string };

export function ParentApp() {
  const [phase, setPhase] = useState<Phase>({ name: 'loading' });
  const [switching, setSwitching] = useState(false);

  const load = useCallback(async (academicYearId?: string) => {
    try {
      setPhase({ name: 'ready', data: await fetchPortal(academicYearId) });
    } catch (err) {
      if (err instanceof ParentApiError && err.status === 401) {
        // Not an error state. No cookie yet, or one that expired after six
        // months — both mean "ask for the code", and calling either of them
        // a failure would send a parent to the parish office over a page
        // that is working exactly as designed.
        setPhase({ name: 'code', error: null });
        return;
      }
      setPhase({
        name: 'error',
        message:
          err instanceof ParentApiError
            ? err.message
            : 'Không kết nối được. Xin kiểm tra mạng và thử lại.',
      });
    }
  }, []);

  const booted = useRef(false);

  useEffect(() => {
    // The other half of the same problem: even with the code captured once,
    // two passes would mean two exchanges and two portal fetches, spending
    // the /parent/session throttle budget to render the same screen twice.
    if (booted.current) return;
    booted.current = true;

    void (async () => {
      const code = INITIAL_CODE;
      if (code) {
        try {
          await openSession(code);
        } catch (err) {
          setPhase({
            name: 'code',
            error:
              err instanceof ParentApiError && err.status === 404
                ? 'Mã trên phiếu không đúng hoặc đã được cấp lại. Xin liên hệ giáo lý viên của lớp.'
                : 'Không kiểm tra được mã. Xin thử lại sau ít phút.',
          });
          return;
        }
      }
      await load();
    })();
  }, [load]);

  const chooseYear = async (academicYearId: string) => {
    setSwitching(true);
    await load(academicYearId);
    setSwitching(false);
  };

  const signOut = async () => {
    await closeSession().catch(() => undefined);
    setPhase({ name: 'code', error: null });
  };

  if (phase.name === 'loading') {
    return <main className="page">Đang tải…</main>;
  }

  if (phase.name === 'error') {
    return (
      <main className="page">
        <h1 style={{ fontSize: 20 }}>Sổ liên lạc</h1>
        <div style={{ ...ui.banner, ...ui.dangerBanner }}>{phase.message}</div>
        <button style={{ ...ui.button, marginTop: 12 }} onClick={() => void load()}>
          Thử lại
        </button>
      </main>
    );
  }

  if (phase.name === 'code') {
    return <CodeForm error={phase.error} onDone={() => void load()} />;
  }

  return (
    <Portal
      data={phase.data}
      switching={switching}
      onChooseYear={(id) => void chooseYear(id)}
      onSignOut={() => void signOut()}
    />
  );
}

/**
 * Typing the code by hand — the fallback for a phone that cannot scan, a
 * printed slip that got wet, or a parent who was read the code over the
 * phone. The QR is the normal path; this is why the code is short enough to
 * be dictated at all.
 */
function CodeForm({
  error,
  onDone,
}: {
  error: string | null;
  onDone: () => void;
}) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(error);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      await openSession(code.trim());
      onDone();
    } catch (err) {
      setMessage(
        err instanceof ParentApiError && err.status === 429
          ? 'Đã thử quá nhiều lần. Xin đợi một phút rồi nhập lại.'
          : 'Mã không đúng. Xin kiểm tra lại phiếu.',
      );
      setBusy(false);
    }
  };

  return (
    <main className="page">
      <h1 style={{ fontSize: 20, marginBottom: 4 }}>Sổ liên lạc</h1>
      <p style={ui.subtle}>Giáo lý — Giáo xứ Bến Hải</p>

              <BackButton
                onBack={() => window.location.href = '/'}
                label="Quay lại"
              />

      <form onSubmit={(e) => void submit(e)} style={{ marginTop: 20 }}>
        <label style={ui.label} htmlFor="code">
          Mã trên phiếu của con em
        </label>
        <input
          id="code"
          style={ui.input}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          // Off, all four. A code read off a paper slip is not a word, and
          // a phone keyboard that autocapitalises or "corrects" it turns a
          // valid code into a wrong one while the parent watches.
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          placeholder="Ví dụ: V1StGXR8Z5jdHi6B"
        />
        <p style={{ ...ui.subtle, marginTop: 8 }}>
          Quét mã QR trên phiếu thì không cần nhập gì cả.
        </p>
        {message && <div style={ui.error}>{message}</div>}
        <button
          type="submit"
          /**
           * Dimmed while disabled, which on this screen is the state it
           * OPENS in — the box starts empty. ui.button has no disabled
           * appearance of its own (nor does any button in the app), and
           * everywhere else that is harmless because the button starts
           * enabled. Here a parent would tap a solid blue "Xem", get
           * nothing, and conclude the page is broken.
           */
          style={{
            ...ui.button,
            marginTop: 16,
            ...(busy || code.trim().length < 8
              ? { opacity: 0.5, cursor: 'default' }
              : null),
          }}
          disabled={busy || code.trim().length < 8}
        >
          {busy ? 'Đang kiểm tra…' : 'Xem'}
        </button>
      </form>
    </main>
  );
}

function Portal({
  data,
  switching,
  onChooseYear,
  onSignOut,
}: {
  data: ParentPortalPayload;
  switching: boolean;
  onChooseYear: (academicYearId: string) => void;
  onSignOut: () => void;
}) {
  const { child, score, rows, years } = data;
  const year = years.find((y) => y.academicYearId === child.academicYearId);

  return (
    <main className="page">
      <header style={{ marginBottom: 16 }}>
        <h1 style={{ fontSize: 20, margin: 0 }}>
          {child.saintName} {child.fullName}
        </h1>
        <p style={{ ...ui.subtle, margin: '4px 0 0' }}>
          {child.className ?? 'Chưa xếp lớp'}
          {child.divisionName ? ` · ${child.divisionName}` : ''}
          {` · Niên khóa ${child.academicYearName}`}
        </p>
      </header>

      {years.length > 1 && (
        <select
          style={{ ...ui.input, marginBottom: 16 }}
          value={child.academicYearId}
          disabled={switching}
          onChange={(e) => onChooseYear(e.target.value)}
          aria-label="Chọn niên khóa"
        >
          {years.map((y) => (
            <option key={y.academicYearId} value={y.academicYearId}>
              Niên khóa {y.academicYearName}
              {y.isCurrent ? ' (hiện tại)' : ''}
            </option>
          ))}
        </select>
      )}

      <ScoreCard score={score} />
      {year && <YearCard year={year} />}
      <AttendanceList rows={rows} />

      <p style={{ ...ui.subtle, marginTop: 24 }}>
        Nếu có gì chưa đúng, xin liên hệ giáo lý viên của lớp — trang này chỉ
        hiển thị, không sửa được.
      </p>
      <button style={{ ...ui.secondaryButton, marginTop: 12 }} onClick={onSignOut}>
        Thoát
      </button>
    </main>
  );
}

function ScoreCard({ score }: { score: ParentPortalPayload['score'] }) {
  return (
    <section style={{ ...ui.card, padding: 14, marginBottom: 16 }}>
      <b style={{ fontSize: 15 }}>Điểm chuyên cần</b>
      <div style={{ fontSize: 32, fontWeight: 700, marginTop: 4 }}>
        {score.scaledScore.toFixed(1)}
      </div>
      <p style={{ ...ui.subtle, margin: '4px 0 0' }}>
        Tính trên {score.sessionCount} buổi đã học · có mặt{' '}
        {score.breakdown.PRESENT}, trễ {score.breakdown.LATE}, vắng có phép{' '}
        {score.breakdown.ABSENT_EXCUSED}, vắng {score.breakdown.ABSENT}
      </p>
    </section>
  );
}

/**
 * Exam results and the two kinds of published remark.
 *
 * Renders nothing at all when there is nothing published — no empty heading,
 * no "chưa có nhận xét". A parent who sees a heading with nothing under it
 * concludes something is missing and rings the catechist; a parent who sees
 * no heading concludes nothing, which is correct, because an unpublished
 * remark and a remark that was never written are the same thing from here.
 */
function YearCard({ year }: { year: ParentYearRow }) {
  if (year.exams.length === 0 && !year.noteForYear) return null;

  return (
    <section style={{ ...ui.card, padding: 14, marginBottom: 16 }}>
      <b style={{ fontSize: 15 }}>Kết quả học tập</b>

      {year.exams.map((exam) => (
        <div key={exam.term} style={{ marginTop: 10 }}>
          <div>
            {exam.term === 'TERM_1' ? 'Học kỳ I' : 'Học kỳ II'}:{' '}
            <b>{exam.score}</b>
          </div>
          {exam.note && (
            <p style={{ margin: '2px 0 0', whiteSpace: 'pre-wrap' }}>
              {exam.note}
            </p>
          )}
        </div>
      ))}

      {year.noteForYear && (
        <div style={{ marginTop: 12 }}>
          <b style={{ fontSize: 14 }}>Nhận xét cả năm</b>
          <p style={{ margin: '2px 0 0', whiteSpace: 'pre-wrap' }}>
            {year.noteForYear}
          </p>
        </div>
      )}
    </section>
  );
}

function AttendanceList({ rows }: { rows: ParentAttendanceRow[] }) {
  if (rows.length === 0) {
    return (
      <section style={{ ...ui.card, padding: 14 }}>
        <b style={{ fontSize: 15 }}>Điểm danh</b>
        <p style={{ ...ui.subtle, margin: '6px 0 0' }}>
          Niên khóa này chưa có buổi học nào.
        </p>
      </section>
    );
  }

  return (
    <section style={{ ...ui.card, padding: 0, overflow: 'hidden' }}>
      <div style={{ padding: 14, paddingBottom: 8 }}>
        <b style={{ fontSize: 15 }}>Điểm danh từng buổi</b>
      </div>
      {rows.map((row) => (
        <Row key={row.date} row={row} />
      ))}
    </section>
  );
}

function Row({ row }: { row: ParentAttendanceRow }) {
  const cancelled = row.sessionType === 'CANCELLED';
  const colour = statusColor(row.status);

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '10px 14px',
        borderTop: '1px solid var(--divider)',
        opacity: row.scorable ? 1 : 0.6,
      }}
    >
      <span style={{ flex: 1, minWidth: 0 }}>
        {formatDate(row.date)}
        {row.title && <span style={ui.subtle}> · {row.title}</span>}
        {cancelled && <span style={ui.subtle}> · nghỉ lễ</span>}
        {!cancelled && !row.scorable && (
          // The child was not enrolled that week. Said out loud, because a
          // greyed-out row with no explanation reads as an error in the
          // system rather than as a fact about the calendar.
          <span style={ui.subtle}> · chưa ghi danh</span>
        )}
      </span>

      {!cancelled && (
        <span
          style={{
            ...ui.statusTag,
            background: colour.bg,
            color: colour.fg,
            border: `1px solid ${colour.border}`,
            flexShrink: 0,
          }}
        >
          {/*
            NULL IS NOT "VẮNG". No sheet was opened for this class that week,
            which the score does count as an absence — but telling a parent
            their child was absent on a Sunday they attended is how the
            catechist's phone rings. The honest label sends that question to
            the adults, where it belongs.
          */}
          {row.status ? STATUS_LABEL[row.status] : 'Chưa điểm danh'}
        </span>
      )}
    </div>
  );
}
