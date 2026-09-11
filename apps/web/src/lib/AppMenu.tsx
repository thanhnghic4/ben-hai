import { ActionMenu, type ActionMenuItem } from './ActionMenu';
import { useT } from './i18n';
import { LogoutIcon } from './icons';
import { useNav } from './nav';

/**
 * ════════════════════════════════════════════════════════════════
 *  WHAT THIS SCREEN CAN DO — AND ONLY THAT
 * ════════════════════════════════════════════════════════════════
 *
 * This menu used to hold two things: the screen's own actions, and the list
 * of everywhere else you could go. The second half is gone. Destinations now
 * live in AppNav — a bar along the bottom of a phone, a rail down the left
 * of a screen — where they are one tap away, visible without being opened,
 * and where the current one is marked.
 *
 * Keeping a copy of them here as well would be worse than either on its own:
 * two lists of the same five places, in two corners, that have to be kept in
 * step, and a ⋮ button in the top-right that a person keeps opening out of
 * habit to find a menu that no longer answers "where can I go".
 *
 * So the button now appears ONLY when this screen has something of its own
 * to offer, and in practice that is the attendance screen: send, re-download.
 * Everywhere else the corner is simply empty, which is the honest rendering
 * of a screen with no housekeeping.
 *
 * THE ONE EXCEPTION IS SIGN-OUT, and only where `onLogout` is passed.
 * Signing out lives in Cài đặt with the sentence that explains it, and that
 * is where people should find it. But the attendance screen has a question
 * to ask first — marks still sitting on this phone — and the guard has to be
 * on a control the person can actually reach from the sheet they are holding.
 * See the note at AttendanceScreen's `header`.
 */
export function AppMenu({
  items = [],
  badge,
}: {
  /** This screen's own actions. */
  items?: ActionMenuItem[];
  /** The one signal that has to survive being folded away: unsent edits. */
  badge?: string | null;
  /**
   * Adds a sign-out row that asks this screen's question first. Omitted
   * everywhere except the attendance sheet.
   */
}) {
  const t = useT();
  // Subscribing to the provider even though nothing is read from it would be
  // a lie about this component's dependencies; the hook is called for the
  // assertion it makes — a menu rendered outside the shell is a bug.
  useNav();

  // Nothing to offer, no button. An empty menu is a control that teaches
  // people it is not worth opening.
  if (items.length === 0) return null;

  return <ActionMenu label={t('menu.label')} badge={badge} items={items} />;
}
