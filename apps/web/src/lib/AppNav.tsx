import type { ReactNode } from 'react';
import { UserRole } from '@benhai/shared';
import { useT } from './i18n';
import {
  BadgeIcon,
  ChecklistIcon,
  GearIcon,
  HomeIcon,
  PeopleIcon,
} from './icons';
import { useNav, type Route } from './nav';

/**
 * ════════════════════════════════════════════════════════════════
 *  THE NAVIGATION — A BAR ALONG THE BOTTOM, A RAIL DOWN THE LEFT
 * ════════════════════════════════════════════════════════════════
 *
 * Until now the only way to get anywhere was the ⋮ button in the TOP RIGHT
 * corner: two taps to reach any screen, in the corner of the phone furthest
 * from a thumb holding it one-handed, and the list of places stayed hidden
 * until it opened. On a phone used standing up in a churchyard that is the
 * wrong end of the screen and one tap too many.
 *
 * ONE COMPONENT, TWO SHAPES, and the shape is chosen in index.css rather
 * than here:
 *
 *   phone  (< 700px)  a fixed bar across the bottom — icon over label,
 *                     inside thumb reach, five targets at most.
 *   screen (≥ 700px)  a rail down the left — icon beside label, the app's
 *                     name at the top, and it never scrolls away.
 *
 * The same rows, in the same order, either way. A person who learns the
 * order on their phone finds it again on the laptop in the office, and there
 * is one list to keep in step instead of two.
 *
 * WHAT IS IN IT, AND WHY EXACTLY THESE:
 *
 *   Trang chính · Điểm danh · Học viên / Quản lý · Cài đặt
 *
 *   - "Xem theo tuần" is NOT a sixth entry. It is the same question as điểm
 *     danh asked about a different week, so it became a segmented control
 *     INSIDE the attendance screen (AttendanceTabs). Two neighbouring tabs
 *     both labelled about attendance is a bar nobody can aim at.
 *   - "Huynh trưởng", "Lớp học" and "Niên khóa" are NOT three more entries.
 *     They are the other registers the same two people set up in the same
 *     week, so they became rows on the QUẢN LÝ hub (screens/ManageScreen.tsx)
 *     — one entry here, a grouped list of four behind it. A bar with học
 *     viên and huynh trưởng side by side was already two rows describing
 *     "the register"; adding lớp học and niên khóa would have made four.
 *   - "Đăng xuất" is NOT an entry. A destructive action with a permanent
 *     seat next to the four things done every Sunday is a mis-tap waiting to
 *     happen. It stays inside Cài đặt, with the sentence that explains it.
 *
 * FOUR ENTRIES FOR EVERYBODY. The third one changes name and depth with the
 * role — a huynh trưởng gets "Học viên", the register straight away; ADMIN
 * and MANAGER get "Quản lý", which opens on a list of the four registers.
 * Same tap, one more door behind it for the people who need the other three.
 * The API refuses everybody else regardless; hiding rows only keeps the bar
 * from handing out 403s.
 */
export function AppNav() {
  const t = useT();
  const { route, go, role } = useNav();

  const mayManageStaff = role === UserRole.ADMIN || role === UserRole.MANAGER;

  const tabs: Tab[] = [
    {
      key: 'home',
      label: t('nav.home'),
      icon: <HomeIcon size={22} />,
      target: { name: 'home' },
      owns: ['home'],
    },
    {
      key: 'attendance',
      label: t('nav.attendance'),
      icon: <ChecklistIcon size={22} />,
      target: { name: 'classes' },
      /*
        The open sheet belongs to this entry, and so does the week review.
        A tab that goes dark the moment you walk through it stops telling you
        where you are, which is the one thing it is for.
      */
      owns: ['classes', 'weeks', 'attendance'],
    },
    /*
      ONE ENTRY, TWO DESTINATIONS. For a huynh trưởng this is the student
      roster and nothing else — one place they can go, so the entry goes
      straight there. For the two tiers who run the register it is Quản lý,
      the hub, and it OWNS every route behind it, so the highlight stays on
      this entry whether they are looking at the list, a child, a huynh
      trưởng, a class or the niên khóa.

      The hub and not the roster, now that there is a hub. The roster used to
      be the landing spot because the switch above it was the only way to
      reach the other three; landing on one of four registers and calling the
      entry "Quản lý" put a person inside a room they had not chosen.
    */
    {
      key: 'register',
      label: mayManageStaff ? t('nav.manage') : t('nav.students'),
      icon: mayManageStaff ? <BadgeIcon size={22} /> : <PeopleIcon size={22} />,
      target: mayManageStaff
        ? { name: 'manage' }
        : { name: 'students', scope: { kind: 'picker' } },
      owns: mayManageStaff
        ? [
            'manage',
            'students',
            'student',
            'catechists',
            'catechist',
            'manageClasses',
            'manageYears',
          ]
        : ['students', 'student'],
    },
    {
      key: 'settings',
      label: t('nav.settings'),
      icon: <GearIcon size={22} />,
      target: { name: 'settings' },
      owns: ['settings'],
    },
  ];

  return (
    <nav className="appnav" aria-label={t('nav.label')}>
      {/* Only drawn on the rail — a phone has the title in the header two
          centimetres above and does not need it twice. */}
      <div className="appnav__brand">{t('common.appName')}</div>

      {tabs.map((tab) => {
        const current = tab.owns.includes(route.name);
        return (
          <button
            key={tab.key}
            type="button"
            className="appnav__tab"
            /*
              `aria-current`, not `aria-selected`: these are links to places,
              not options in a tablist, and a screen reader should say
              "current page" rather than "selected".
            */
            aria-current={current ? 'page' : undefined}
            /*
              The selected row is filled AND marked with a bar AND carries
              aria-current — never colour alone. Same rule as the segmented
              controls; see DisplaySettings.
            */
            data-current={current ? '' : undefined}
            /*
              Tapping the entry you are already on returns to its ROOT — out
              of an open sheet, out of a child's profile. That is what every
              phone does, and it is the cheapest way back out of a screen
              somebody wandered into, so `go` is called either way.
            */
            onClick={() => go(tab.target)}
          >
            <span className="appnav__icon">{tab.icon}</span>
            <span className="appnav__label">{tab.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

interface Tab {
  key: string;
  label: string;
  icon: ReactNode;
  /** Where the entry goes — its root, never the screen you last had open. */
  target: Route;
  /** The route names that count as "you are in here". */
  owns: Route['name'][];
}
