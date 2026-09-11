import { useT } from './i18n';
import { useNav } from './nav';

/**
 * ════════════════════════════════════════════════════════════════
 *  ONE ATTENDANCE SECTION, TWO QUESTIONS
 * ════════════════════════════════════════════════════════════════
 *
 * "Điểm danh" and "Xem theo tuần" were two entries in the menu, side by
 * side, both about attendance, distinguishable only by reading them. They
 * are not two places: they are this Sunday and the other Sundays.
 *
 *   Tuần này  — the class list, download, mark. The Sunday-morning job.
 *   Theo tuần — which weeks have been marked and which were missed. The
 *               Monday-at-a-desk question.
 *
 * So they are one destination with a switch across the top, in the same
 * position on both screens. The class list still has NO week picker — see
 * the note in ClassListScreen: a fifty-option dropdown on the screen opened
 * at 08:00 in a churchyard is fifty chances to mark the wrong Sunday. This
 * switch has two options and neither of them changes what a tap on a child
 * does.
 *
 * The two routes stay separate underneath (`classes`, `weeks`) because they
 * are separate screens with separate queries; the tab bar treats both as
 * "you are in điểm danh", so switching here never moves the highlight at the
 * bottom of the screen.
 */
export function AttendanceTabs({ current }: { current: 'today' | 'weeks' }) {
  const t = useT();
  const { go } = useNav();

  const tabs = [
    { key: 'today' as const, label: t('att.tab.today') },
    { key: 'weeks' as const, label: t('att.tab.weeks') },
  ];

  return (
    <div className="segmented" role="group" aria-label={t('att.tab.label')}>
      {tabs.map((tab) => (
        <button
          key={tab.key}
          type="button"
          className="segmented__option"
          // Filled AND outlined AND aria-pressed — never colour alone. Same
          // rule as the theme/language switches; see DisplaySettings.
          aria-pressed={tab.key === current}
          data-selected={tab.key === current ? '' : undefined}
          onClick={() =>
            go(tab.key === 'today' ? { name: 'classes' } : { name: 'weeks' })
          }
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
