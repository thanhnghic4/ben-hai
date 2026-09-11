import type { ReactNode } from 'react';
import { formatDate } from './format';
import { useT } from './i18n';
import { ui } from './ui';

/** One row of the list: a week, and whatever the caller wants said under it. */
export interface WeekRow {
  /** YYYY-MM-DD */
  date: string;
  /** 1-based, so the screen can say "tuần 12". */
  index: number;
  /** The action it would take, sheets already marked — whatever the caller knows. */
  note?: ReactNode;
}

/**
 * ════════════════════════════════════════════════════════════════
 *  TUẦN NÀO HỌC, TUẦN NÀO NGHỈ
 * ════════════════════════════════════════════════════════════════
 *
 * One component for BOTH doors into this decision: the form that creates a
 * year (where the weeks are computed on the phone from the two dates typed
 * in) and the editor that changes them afterwards (where they come from the
 * server with sheet counts attached).
 *
 * Two doors, one control, on purpose. This is the tick box that decides
 * whether a Sunday counts towards a thousand children's attendance scores; a
 * second implementation of it is a second set of edge cases in the one place
 * this app can least afford them.
 *
 * A NAMED TWO-STATE BUTTON, not a bare checkbox. "Nghỉ" and "Học" are the two
 * words the parish uses, and a tick box labelled with neither is a control
 * whose meaning has to be guessed on the screen where guessing wrong removes
 * a week from every score.
 *
 * THE REASON IS PART OF TURNING A WEEK OFF, which is why the field appears
 * attached to the row rather than in a summary at the bottom. A week that
 * vanishes from a child's report with no explanation is the question the
 * catechist gets asked and cannot answer.
 */
export function WeekPicker({
  weeks,
  skips,
  onChange,
  disabled = false,
}: {
  weeks: WeekRow[];
  /** date → reason. A week is off exactly when it has a key here. */
  skips: Record<string, string>;
  onChange: (next: Record<string, string>) => void;
  /** A closed year draws the whole list and changes none of it. */
  disabled?: boolean;
}) {
  const t = useT();

  function toggle(date: string) {
    const next = { ...skips };
    if (date in next) delete next[date];
    else next[date] = '';
    onChange(next);
  }

  return (
    <>
      {weeks.map((week) => {
        const off = week.date in skips;
        return (
          <div
            key={week.date}
            style={{
              padding: '10px 16px',
              borderTop: '1px solid var(--divider)',
              background: off ? 'var(--bg-sunken)' : undefined,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <b style={off ? { color: 'var(--fg-muted)' } : undefined}>
                  {t('yearWeeks.weekLabel', { index: week.index })}{' '}
                  {formatDate(week.date)}
                </b>
                {week.note && <div style={ui.subtle}>{week.note}</div>}
              </span>

              <button
                style={{
                  ...ui.dangerButton,
                  /*
                    The full `border` shorthand, not `borderColor`: ui.dangerButton
                    already sets `border`, and React warns (correctly) that mixing a
                    shorthand with one of its longhands leaves the result depending
                    on which one it applied last.
                  */
                  ...(off
                    ? {}
                    : {
                        color: 'var(--ok)',
                        background: 'var(--bg-sunken)',
                        border: '1px solid var(--border-strong)',
                      }),
                  flexShrink: 0,
                }}
                disabled={disabled}
                onClick={() => toggle(week.date)}
              >
                {off ? t('yearWeeks.isOff') : t('yearWeeks.isHeld')}
              </button>
            </div>

            {off && (
              <input
                style={{ ...ui.input, marginTop: 8 }}
                placeholder={t('yearWeeks.reasonPlaceholder')}
                value={skips[week.date]}
                disabled={disabled}
                onChange={(e) =>
                  onChange({ ...skips, [week.date]: e.target.value })
                }
              />
            )}
          </div>
        );
      })}
    </>
  );
}

/** The list as the API wants it: trimmed reasons, one entry per week off. */
export function toSkipList(
  skips: Record<string, string>,
): { date: string; reason: string }[] {
  return Object.entries(skips).map(([date, reason]) => ({
    date,
    reason: reason.trim(),
  }));
}

/** true while any week off is still missing its reason — nothing saves until it is written. */
export function missingReason(skips: Record<string, string>): boolean {
  return Object.values(skips).some((reason) => reason.trim() === '');
}
