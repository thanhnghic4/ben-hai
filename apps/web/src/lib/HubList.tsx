import type { ReactNode } from 'react';
import { AppHeader } from './AppHeader';
import { ChevronRightIcon } from './icons';

/**
 * ════════════════════════════════════════════════════════════════
 *  THE HUB — A GROUPED LIST, THE WAY A PHONE DOES IT
 * ════════════════════════════════════════════════════════════════
 *
 * This file used to be SettingsList.tsx and belonged to one screen. It is
 * now the shape of BOTH front doors in the app — Cài đặt and Quản lý —
 * because they are the same kind of place and were being drawn two different
 * ways.
 *
 * WHAT THEY HAVE IN COMMON. Neither is a task. Each is a small, fixed set of
 * places a person visits a few times a year, none of which fits on a tab
 * bar, all of which need a name long enough to be unambiguous ("Chẩn đoán hệ
 * thống", "Niên khóa") and a sentence of explanation now and then. That is
 * exactly the problem the grouped list on everybody's phone solves.
 *
 * WHAT THEY LOOKED LIKE BEFORE. Cài đặt was already this. Quản lý was a
 * segmented switch across the top of four screens — the AttendanceTabs
 * pattern, borrowed from a place it fits and dropped somewhere it does not:
 *
 *   - A segmented control is for ONE subject asked different ways (this
 *     week / any week). Quản lý is four different subjects with four
 *     different shapes of screen, and a switch says they are views of one
 *     thing.
 *   - Four labels never fit. `segmented--wide` let the row scroll
 *     sideways, so on a 375px phone "Niên khóa" was off the right edge —
 *     an entry point nobody scrolls a switch to find.
 *   - It sat ABOVE the header on two screens and BELOW it on the other
 *     two, so walking between the four tabs made the title jump.
 *   - It had nowhere to say anything. "Niên khóa trước, rồi lớp học" is the
 *     one thing a new academic secretary needs told, and a switch has no
 *     room to tell them.
 *
 * So Quản lý is now a list of four rows with a page behind each, and both
 * front doors are built out of the three pieces below. Learn one, you know
 * the other.
 *
 * `value` on the right is not decoration. It is what makes a list worth
 * reading without opening anything: "Hiển thị — Theo máy · Tiếng Việt"
 * answers the question most people came to ask, so they never open the row.
 */

/**
 * The page a hub row leads to — and the hub itself, which is the same page
 * with no `back`.
 *
 * One component for both so the two levels cannot drift apart: the title
 * sits in the same place, the back button is on its own line above it, and a
 * sub-page of Cài đặt and a sub-page of Quản lý are laid out identically.
 */
export function HubScreen({
  title,
  subtitle,
  back,
  children,
}: {
  title: ReactNode;
  /** The line under the title — what this page is for, in one sentence. */
  subtitle?: ReactNode;
  /**
   * Back to the hub list. Omitted ON the list, which is where it leads.
   *
   * Back and NOT the navigation's own entry, even though that entry lands in
   * the same place. The bar highlights Quản lý (or Cài đặt) the whole time
   * you are down here — that is what tells you which section you are in —
   * and a person one level deep looks for back, at the top left, where every
   * other screen in this app keeps it.
   */
  back?: { label: string; onClick: () => void };
  children: ReactNode;
}) {
  return (
    <main className="page">
      <AppHeader title={title} subtitle={subtitle} back={back} />
      {children}
    </main>
  );
}

export function HubGroup({
  title,
  footer,
  children,
}: {
  /** Small caps heading above the group. Omitted for a group of one. */
  title?: string;
  /** The sentence UNDER the group — where a caveat goes, never inside a row. */
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="hubgroup">
      {title && <h2 className="hubgroup__title">{title}</h2>}
      <div className="hubgroup__body">{children}</div>
      {footer && <p className="hubgroup__footer">{footer}</p>}
    </section>
  );
}

export function HubRow({
  icon,
  label,
  value,
  tint,
  danger = false,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  /** The current setting or count, right-aligned. See the note above. */
  value?: ReactNode;
  /** Overrides the icon tile's colour, for a row worth telling apart. */
  tint?: string;
  /**
   * Red label, and NO chevron: this row does something rather than opening
   * something, and a chevron on it would promise a page that never comes.
   */
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" className="hubrow" onClick={onClick}>
      <span
        className="hubrow__icon"
        style={
          tint
            ? { color: tint, borderColor: tint, background: 'var(--bg-sunken)' }
            : undefined
        }
      >
        {icon}
      </span>
      <span
        className="hubrow__label"
        style={danger ? { color: 'var(--danger)', fontWeight: 700 } : undefined}
      >
        {label}
      </span>
      {value && <span className="hubrow__value">{value}</span>}
      {!danger && (
        <span className="hubrow__chevron">
          <ChevronRightIcon />
        </span>
      )}
    </button>
  );
}
