import { createContext, useContext, type ReactNode } from 'react';
import type { StudentScope } from '../screens/StudentsScreen';

/**
 * ════════════════════════════════════════════════════════════════
 *  WHERE YOU ARE, AND THE ONE WAY TO GO SOMEWHERE ELSE
 * ════════════════════════════════════════════════════════════════
 *
 * The route type used to live in App.tsx and every screen was handed its own
 * hand-wired callbacks — `onBack`, `onOpenStudents`, `onLogout` — which was
 * fine while only the home screen could reach anything. It stopped being
 * fine the moment the menu had to appear on EVERY screen: a menu with five
 * destinations would have meant five more props threaded through four
 * screens, and a component two levels down inside the attendance card would
 * have needed all of them passed to it as well.
 *
 * So the destinations are a context. Screens keep their own `onBack` props —
 * back is about where you CAME FROM, which only the caller knows — and the
 * menu reads `go` straight off the provider wherever it happens to be
 * rendered.
 *
 * Still no router. See the note in App.tsx: nothing here is deep-linked, and
 * a browser back button on a screen holding unsent attendance is the exact
 * behaviour to avoid.
 */
/**
 * The sub-pages of Cài đặt. See the `settings` route below.
 *
 * Niên khóa used to be one of these and is not any more: it is not a
 * preference, it is the first of the four registers an academic board sets
 * up, and it now lives under Quản lý with the other three.
 */
export type SettingsSection = 'display' | 'account' | 'diagnostics';

export type Route =
  | { name: 'home' }
  | { name: 'classes' }
  /**
   * `from` is how back gets home from a sheet opened three Sundays ago.
   *
   * The sheet screen has one back button and two ways in — the class list on
   * a Sunday, and the week review at a desk — and landing a person on the
   * class list after they walked in from October is how a screen loses
   * somebody's place. It is a route name and not a full Route because the
   * only thing back needs to know here is which of the two lists to redraw.
   */
  | { name: 'attendance'; sheetId: string; from?: 'classes' | 'weeks' }
  /** Reviewing what was marked, week by week. Everyone, scoped to their classes. */
  | { name: 'weeks' }
  | { name: 'students'; scope: StudentScope }
  /**
   * The staff register. ADMIN/MANAGER only — and the check that matters is
   * the SERVER's: every route behind these two screens is role-gated, so the
   * menu hiding them is a courtesy to everyone else, not the control.
   */
  | { name: 'catechists' }
  | { name: 'catechist'; personId: string }
  /**
   * ════════════════════════════════════════════════════════════════
   *  QUẢN LÝ — A HUB, AND THE FOUR REGISTERS BEHIND IT
   * ════════════════════════════════════════════════════════════════
   *
   * `manage` is the hub: the grouped list of thiếu nhi, huynh trưởng, lớp
   * học and niên khóa, drawn with the same pieces as Cài đặt (lib/HubList.tsx).
   * It replaced a segmented switch pinned across the top of all four screens;
   * the argument is in that file.
   *
   * The four are still SEPARATE ROUTES rather than sections of `manage`, and
   * this is the one place Quản lý and Cài đặt differ underneath. Cài đặt's
   * sub-pages are four small panels with no state worth naming, so `section`
   * costs nothing. These four bring four sets of queries with them, and two
   * of them already have child screens — a child's profile, a huynh trưởng's
   * — whose back button has to land on the roster and page it came from.
   * Folding those into one route would mean re-deriving that from a section
   * name. What a person sees is identical either way: a list of rows, and a
   * page behind each with back at the top left.
   */
  | { name: 'manage' }
  | { name: 'manageClasses' }
  | { name: 'manageYears' }
  /**
   * Cài đặt, and everything that has moved underneath it.
   *
   * `section` is what makes this one route instead of four. The screen is an
   * iOS-style grouped list whose rows push a sub-page — appearance, the
   * account, the academic years, the diagnostics — and every one of those
   * pages goes back to exactly one place: the list. A route per section would
   * say they are four destinations; they are one destination with four
   * drawers, and the tab bar highlights the same tab throughout.
   *
   * The academic year in particular is ADMIN-only board housekeeping done a
   * few times a year — exactly the sort of thing that belongs behind Cài đặt
   * rather than competing for one of five slots on a tab bar. As always the
   * check that matters is the server's: every route behind it is role-gated.
   */
  | { name: 'settings'; section?: SettingsSection }
  /**
   * `back` is carried rather than remembered: coming out of a profile has to
   * land on the class and page the user came from. Storing it in the roster
   * screen instead would lose it the moment that screen unmounts, which is
   * exactly what opening a profile does.
   */
  | { name: 'student'; personId: string; back: StudentScope };

export interface Nav {
  /** Where the app is now — the menu greys out the row you are standing on. */
  route: Route;
  go: (route: Route) => void;
  logout: () => void;
  /**
   * The signed-in tier, carried here for ONE purpose: deciding which
   * destinations the menu lists.
   *
   * It is not a permission. Every screen it unlocks is protected by the API,
   * which re-derives the caller's role from their token on every request —
   * this only decides whether a row worth tapping is drawn. A menu that
   * offers the academic board's register to a huynh trưởng is a menu that
   * hands out 403s, which reads to the person holding the phone as the app
   * being broken.
   */
  role: string;
}

const NavContext = createContext<Nav | null>(null);

export function NavProvider({ value, children }: { value: Nav; children: ReactNode }) {
  return <NavContext.Provider value={value}>{children}</NavContext.Provider>;
}

/**
 * Throws rather than returning null when there is no provider. A menu that
 * silently renders with dead rows is a bug you find on a Sunday; a blank
 * screen in development is a bug you find on the Tuesday you caused it.
 */
export function useNav(): Nav {
  const nav = useContext(NavContext);
  if (!nav) throw new Error('useNav must be used inside <NavProvider>');
  return nav;
}
