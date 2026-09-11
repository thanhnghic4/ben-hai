import { useState } from 'react';
import type { ArchivePersonDto, RemovePersonResult } from '@benhai/shared';
import { useT, type MessageKey } from './i18n';
import { ui } from './ui';

/**
 * ════════════════════════════════════════════════════════════════
 *  "XÓA" — TWO DIFFERENT OPERATIONS, NAMED APART
 * ════════════════════════════════════════════════════════════════
 *
 * The same panel for a child and for a huynh trưởng, because the decision is
 * the same one and getting it wrong costs the same thing.
 *
 * WHAT THE WORD ACTUALLY MEANS, almost always, is "em này nghỉ học" — and
 * that must not delete anything. Their attendance, their scores, the sheets
 * that name them are the register; a register you can delete from is not a
 * register. So the big, ordinary, reversible button is CHO NGHỈ: the
 * enrolments close on a date, the person leaves this year's rosters, and
 * everything they did stays exactly where it is.
 *
 * The other operation — XÓA HẲN — exists for the row typed in thirty seconds
 * ago with the name spelled wrong. It is small, red, behind a confirmation,
 * and **the screen does not decide whether it is allowed**: the server counts
 * what is behind the person and refuses with a sentence naming it. That is
 * deliberate. A client-side guess about whether a delete is safe is a guess
 * that goes stale between the render and the tap, and the one time it is
 * wrong is the time somebody loses four years of a child's record.
 *
 * THE REASON IS REQUIRED on the archive, and it is not bureaucracy: "vì sao
 * em X biến mất khỏi lớp hồi tháng 11" is asked every single year, and an
 * archive with no sentence attached makes it unanswerable.
 *
 * THE DATE DEFAULTS TO TODAY AND IS USUALLY IN THE PAST. "Em nghỉ từ tháng
 * 11" gets entered in January; closing the window today instead would count
 * two months of absences against a child who had already left.
 */
export function RosterActions({
  personName,
  inactive,
  labels,
  busy,
  onArchive,
  onRestore,
  onDelete,
}: {
  personName: string;
  /** PersonStatus is INACTIVE — they have already been taken off the register. */
  inactive: boolean;
  /** The two words that differ between a child and a catechist. */
  labels: { archive: MessageKey; archiveHint: MessageKey };
  busy: boolean;
  onArchive: (dto: ArchivePersonDto) => Promise<RemovePersonResult>;
  onRestore: () => Promise<RemovePersonResult>;
  onDelete: () => Promise<RemovePersonResult>;
}) {
  const t = useT();
  const [mode, setMode] = useState<'idle' | 'archive' | 'delete'>('idle');
  const [reason, setReason] = useState('');
  const [effectiveTo, setEffectiveTo] = useState(today());
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [working, setWorking] = useState(false);

  async function run(work: () => Promise<RemovePersonResult>, done: MessageKey) {
    setWorking(true);
    setError(null);
    setNotice(null);
    try {
      await work();
      setNotice(t(done, { name: personName }));
      setMode('idle');
      setReason('');
    } catch (e) {
      // The server's own sentence, verbatim. A delete refused because the
      // child has 42 attendance records must SAY that — "không xóa được"
      // teaches people the app is broken and sends them to ask an admin.
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setWorking(false);
    }
  }

  const disabled = busy || working;

  return (
    <section style={ui.card}>
      <b>{t('roster.title')}</b>

      {inactive ? (
        <>
          <div style={{ ...ui.banner, ...ui.neutralBanner }}>
            {t('roster.isInactive')}
          </div>
          <button
            style={{ ...ui.secondaryButton, marginTop: 12 }}
            disabled={disabled}
            onClick={() => void run(onRestore, 'roster.restored')}
          >
            {t('roster.restore')}
          </button>
          {/*
            Said out loud, because it is the one thing somebody pressing
            "nhận lại" will assume happened: the person is back on the
            register, but not back in a class. Which class and from what date
            is a separate decision — guessing it would backdate them into
            weeks of absences they were never expected at.
          */}
          <p style={{ ...ui.subtle, marginTop: 8 }}>{t('roster.restoreHint')}</p>
        </>
      ) : (
        <p style={{ ...ui.subtle, marginTop: 4 }}>{t(labels.archiveHint)}</p>
      )}

      {!inactive && mode !== 'archive' && (
        <button
          style={{ ...ui.secondaryButton, marginTop: 8 }}
          disabled={disabled}
          onClick={() => setMode('archive')}
        >
          {t(labels.archive)}
        </button>
      )}

      {mode === 'archive' && (
        <div className="rise" style={{ ...ui.card, ...ui.confirmCard }}>
          <label style={{ ...ui.label, marginTop: 0 }}>
            {t('roster.reason')}
          </label>
          <input
            style={ui.input}
            placeholder={t('roster.reasonPlaceholder')}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />

          <label style={ui.label}>{t('roster.effectiveTo')}</label>
          <input
            type="date"
            style={ui.input}
            value={effectiveTo}
            onChange={(e) => setEffectiveTo(e.target.value)}
          />
          <p style={{ ...ui.subtle, marginTop: 6 }}>{t('roster.effectiveToHint')}</p>

          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <button
              style={{ ...ui.button, marginTop: 0, width: 'auto' }}
              disabled={disabled || reason.trim() === ''}
              onClick={() =>
                void run(
                  () => onArchive({ reason: reason.trim(), effectiveTo }),
                  'roster.archived',
                )
              }
            >
              {working ? t('common.saving') : t(labels.archive)}
            </button>
            <button
              style={ui.secondaryButton}
              disabled={disabled}
              onClick={() => setMode('idle')}
            >
              {t('common.cancel')}
            </button>
          </div>
        </div>
      )}

      {/* ── the real delete ─────────────────────────────────────── */}
      <div
        style={{
          marginTop: 16,
          paddingTop: 12,
          borderTop: '1px solid var(--divider)',
        }}
      >
        {mode !== 'delete' ? (
          <>
            <button
              style={ui.dangerButton}
              disabled={disabled}
              onClick={() => setMode('delete')}
            >
              {t('roster.delete')}
            </button>
            <p style={{ ...ui.subtle, marginTop: 8 }}>{t('roster.deleteHint')}</p>
          </>
        ) : (
          <div
            className="rise"
            style={{
              border: '1px solid var(--danger-border)',
              background: 'var(--danger-bg)',
              borderRadius: 8,
              padding: 10,
            }}
          >
            <div style={{ color: 'var(--danger-strong)', fontWeight: 600 }}>
              {t('roster.deleteConfirm', { name: personName })}
            </div>
            <p style={{ ...ui.subtle, marginTop: 6 }}>
              {t('roster.deleteConfirmHint')}
            </p>
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <button
                style={ui.dangerButton}
                disabled={disabled}
                onClick={() => void run(onDelete, 'roster.deleted')}
              >
                {working ? t('common.saving') : t('roster.deleteGo')}
              </button>
              <button
                style={ui.secondaryButton}
                disabled={disabled}
                onClick={() => setMode('idle')}
              >
                {t('common.cancel')}
              </button>
            </div>
          </div>
        )}
      </div>

      {notice && (
        <div className="rise" style={{ ...ui.banner, ...ui.infoBanner }}>
          {notice}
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

/** Today in the parish, as YYYY-MM-DD for a date input. */
function today(): string {
  return new Date().toLocaleDateString('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
  });
}
