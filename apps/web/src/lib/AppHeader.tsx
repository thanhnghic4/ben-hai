import type { ReactNode } from 'react';
import { AppMenu } from './AppMenu';
import { Avatar } from './Avatar';
import type { ActionMenuItem } from './ActionMenu';
import { ArrowLeftIcon } from './icons';
import { ui } from './ui';

/**
 * ════════════════════════════════════════════════════════════════
 *  ONE HEADER, SO EVERY SCREEN STARTS THE SAME WAY
 * ════════════════════════════════════════════════════════════════
 *
 * Back at the top left, title under it, menu at the top right. Every screen,
 * same two corners, same order — the two controls that are on all of them
 * never move, and the only thing that changes between screens is the words
 * in the middle.
 *
 * The back button sits on its OWN line above the title rather than beside
 * it. "Về trang chính" and a class name on one row is a row that wraps on a
 * 375px phone, and a wrapped header pushes the first child's name below the
 * fold on the screen where that name is the whole point.
 */
export function AppHeader({
  title,
  subtitle,
  back,
  avatarName,
  menuItems,
  menuBadge,
}: {
  title: ReactNode;
  /** The line under the title — a date, a count, a class. */
  subtitle?: ReactNode;
  /**
   * A full name, when this screen is ABOUT one person — the two profiles,
   * and nothing else. It draws the same circle their row in the roster had,
   * so tapping a name leads somewhere that looks like the place it came
   * from. A screen about a list, a week or a setting has no face and gets
   * no circle.
   */
  avatarName?: string;
  /** Omitted on the home screen, which is the place back would lead to. */
  back?: { label: string; onClick: () => void };
  menuItems?: ActionMenuItem[];
  menuBadge?: string | null;
}) {
  return (
    <>
      {back && (
        <button
          style={{ ...ui.backButton, marginBottom: 12 }}
          onClick={back.onClick}
        >
          <ArrowLeftIcon />
          {back.label}
        </button>
      )}

      <div
        style={{
          display: 'flex',
          alignItems: avatarName ? 'center' : 'flex-start',
          gap: 12,
          marginBottom: 4,
        }}
      >
        {avatarName !== undefined && <Avatar name={avatarName} size={52} />}
        {/* min-width:0 so a long class name truncates its own line instead
            of shoving the menu button off the right edge. */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1 style={{ marginTop: 0, marginBottom: subtitle ? 4 : 0 }}>{title}</h1>
          {subtitle && <div style={ui.subtle}>{subtitle}</div>}
        </div>
        <AppMenu items={menuItems} badge={menuBadge} />
      </div>
    </>
  );
}
