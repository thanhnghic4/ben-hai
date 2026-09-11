import { useEffect, useState } from 'react';
import type { AttendanceAuditEntry, AttendanceAuditHistory } from '@benhai/shared';
import { api } from './api';
import { BottomSheet } from './BottomSheet';
import { formatDate, formatTime } from './format';
import { roleLabel, statusLabel, useT, type Translate } from './i18n';
import { statusColor, ui } from './ui';

/**
 * ════════════════════════════════════════════════════════════════
 *  "AI SỬA ĐIỂM DANH CỦA CON TÔI?" — ANSWERED IN THE APP
 * ════════════════════════════════════════════════════════════════
 *
 * Every override has always written an AuditLog row (see attendance.service:
 * applyOverride). Until now nothing could read one back without a psql
 * prompt, which meant the trail existed for auditors and not for the parish —
 * and the person who actually gets asked, in the churchyard, on Sunday, is
 * the catechist.
 *
 * So this is open to everyone who may look the child up at all, not only to
 * the people who may make the edit. It is also why the reason box could stop
 * being mandatory: a visible history of WHO changed WHAT, WHEN answers the
 * question that the required-sentence box was standing in for.
 *
 * FETCHED WHEN OPENED, and never cached in IndexedDB. This is a desk
 * question asked with a network, unlike the register itself — and a stale
 * copy of an audit trail is worse than none, because it is the one thing on
 * screen nobody would think to doubt.
 */
export function AttendanceHistorySheet({
  studentId,
  studentName,
  onClose,
}: {
  studentId: string;
  studentName: string;
  onClose: () => void;
}) {
  const t = useT();
  const [state, setState] = useState<
    | { kind: 'loading' }
    | { kind: 'error'; message: string }
    | { kind: 'ready'; entries: AttendanceAuditEntry[] }
  >({ kind: 'loading' });

  useEffect(() => {
    let live = true;
    api<AttendanceAuditHistory>(`/attendance/students/${studentId}/audit`)
      .then((data) => {
        if (live) setState({ kind: 'ready', entries: data.entries });
      })
      .catch((error: unknown) => {
        if (!live) return;
        setState({
          kind: 'error',
          message: error instanceof Error ? error.message : String(error),
        });
      });
    // The flag, not an AbortController: closing the panel mid-flight must
    // not leave React setting state on an unmounted component, and the
    // request itself is one small GET that is cheaper to let finish.
    return () => {
      live = false;
    };
  }, [studentId]);

  return (
    <BottomSheet
      title={t('audit.title')}
      subtitle={studentName}
      onClose={onClose}
    >
      {state.kind === 'loading' && <p style={ui.subtle}>{t('common.loading')}</p>}

      {state.kind === 'error' && (
        <div style={ui.error}>
          {t('audit.failed', { reason: state.message })}
        </div>
      )}

      {state.kind === 'ready' && state.entries.length === 0 && (
        /*
          NOT an error, and worth saying in full: an empty history means the
          register has never been touched after the fact, which is the good
          case and the common one. "Chưa có" alone would read as a failure.
        */
        <p style={ui.subtle}>{t('audit.empty')}</p>
      )}

      {state.kind === 'ready' && state.entries.length > 0 && (
        <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {state.entries.map((entry) => (
            <Entry key={entry.id} entry={entry} t={t} />
          ))}
        </ol>
      )}
    </BottomSheet>
  );
}

/**
 * ONE EDIT, read top to bottom as a sentence:
 *
 *   the Sunday that changed → from what, to what → who and when → why.
 *
 * The Sunday leads because it is what a dispute is about ("con tôi có đi học
 * ngày 12/10"), and the moment of the edit comes second: they are different
 * dates, weeks apart, and a row that showed only one of them would be read
 * as the other.
 */
function Entry({ entry, t }: { entry: AttendanceAuditEntry; t: Translate }) {
  const to = entry.to ? statusColor(entry.to) : null;

  return (
    <li
      style={{
        padding: '10px 0',
        borderTop: '1px solid var(--border)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <b>{t('audit.session', { date: formatDate(entry.date) })}</b>
        <span style={ui.subtle}>{entry.className}</span>
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          flexWrap: 'wrap',
          marginTop: 6,
        }}
      >
        {/*
          The OLD value stays visible, struck through — a history that showed
          only what a record became would not let anybody check whether the
          change was the one they were told about.
        */}
        <span
          style={{
            ...ui.statusTag,
            background: 'var(--bg-sunken)',
            color: 'var(--fg-muted)',
            borderColor: 'var(--border)',
            textDecoration: 'line-through',
          }}
        >
          {entry.from ? statusLabel(t, entry.from) : t('audit.noRecord')}
        </span>
        <span aria-hidden style={ui.subtle}>
          →
        </span>
        <span
          style={{
            ...ui.statusTag,
            background: to?.bg ?? 'var(--bg-sunken)',
            color: to?.fg ?? 'var(--fg)',
            borderColor: to?.border ?? 'var(--border)',
          }}
        >
          {entry.to ? statusLabel(t, entry.to) : t('audit.noRecord')}
        </span>
      </div>

      <div style={{ ...ui.subtle, marginTop: 6 }}>
        {t('audit.by', {
          name: entry.actorName ?? t('audit.unknownActor'),
          at: `${formatTime(entry.at)} ${formatDate(entry.at.slice(0, 10))}`,
        })}
        {entry.actorRole ? ` · ${roleLabel(t, entry.actorRole)}` : ''}
      </div>

      {/*
        The reason is optional (see overrideAttendanceSchema) and simply
        absent when nobody typed one. No "không có lý do" placeholder: it
        would read as an accusation of a thing the app stopped asking for.
      */}
      {entry.reason && (
        <div style={{ marginTop: 4, fontSize: 14 }}>
          <span style={ui.subtle}>{t('audit.reason')}: </span>
          {entry.reason}
        </div>
      )}
    </li>
  );
}
