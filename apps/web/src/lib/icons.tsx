/**
 * Inline SVGs, drawn by hand rather than pulled from an icon package.
 *
 * The app uses a dozen glyphs. A dependency for that is a dependency the
 * person taking this over later has to learn, keep updated and ship — for
 * a couple of hundred lines of path data (README, on why there is no CSS
 * framework either).
 *
 * Both use `stroke="currentColor"`, so the button's own colour drives them
 * and a disabled button greys its icon with no extra styling.
 */

interface IconProps {
  size?: number;
}

/**
 * Back. Drawn, not typed.
 *
 * This used to be the character "←", which renders as whatever arrow the
 * device's fallback font happens to hold — a different weight and a
 * different baseline from the text beside it on every phone in the parish,
 * and on Android usually a thin, badly-centred one. A path is the same
 * everywhere and lines up with the label because it inherits its colour and
 * sits on the flex row with it.
 */
export function ArrowLeftIcon({ size = 18 }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
    >
      <path d="M19 12H5" />
      <polyline points="11 18 5 12 11 6" />
    </svg>
  );
}

/** Re-fetch from the server. A circular arrow: the universal "làm mới". */
export function RefreshIcon({ size = 20 }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
    >
      <path d="M20 11a8 8 0 1 0-.6 4" />
      <polyline points="20 4 20 11 13.5 11" />
    </svg>
  );
}

/**
 * Push the queue to the server. An arrow leaving the device, not a pair of
 * cycling arrows: this is one-way and manual, and a "sync" glyph would
 * suggest something automatic and two-way — which is exactly what this app
 * deliberately does NOT do while attendance is being taken.
 */
export function UploadIcon({ size = 20 }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
    >
      <path d="M12 16V4" />
      <polyline points="6.5 9.5 12 4 17.5 9.5" />
      <path d="M4 16v2.5A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5V16" />
    </svg>
  );
}

/**
 * The same path, mirrored — a "go on into this" marker at the end of a row.
 * Small and quiet: it is an affordance, not an action of its own.
 */
export function ForwardArrow({ size = 14 }: IconProps) {
  return (
    <span style={{ display: 'inline-flex', transform: 'rotate(180deg)' }}>
      <ArrowLeftIcon size={size} />
    </span>
  );
}

/**
 * A bookmark, for a row whose edit has not reached the server.
 *
 * Filled, and hung off the top-left edge of the card the way a ribbon marker
 * hangs out of a book: it flags the page without being something to press.
 * The pill it replaced sat inline with real controls and read as a button —
 * a "chưa đồng bộ" chip that does nothing when tapped teaches people that
 * tapping things here does nothing.
 */
export function BookmarkIcon({ size = 22 }: IconProps) {
  return (
    <svg
      width={size}
      height={size * 1.25}
      viewBox="0 0 16 20"
      fill="currentColor"
      aria-hidden
      focusable="false"
    >
      <path d="M2 0h12a2 2 0 0 1 2 2v17.2a.8.8 0 0 1-1.25.66L8 15.4l-6.75 4.46A.8.8 0 0 1 0 19.2V2a2 2 0 0 1 2-2Z" />
    </svg>
  );
}

/** A cross — discard, cancel, take it back. */
export function CloseIcon({ size = 18 }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      aria-hidden
      focusable="false"
    >
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

/** Sign out — an arrow leaving through a doorway. */
export function LogoutIcon({ size = 18 }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
    >
      <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" />
      <polyline points="9 16 4 12 9 8" />
      <path d="M4 12h11" />
    </svg>
  );
}

/**
 * ── THE NAVIGATION GLYPHS ────────────────────────────────────────
 *
 * Four more, added when the menu became the app's one way of getting
 * around. They are never alone: every one sits beside its own word in the
 * menu, so none of them has to be guessed at. They exist so the eye can
 * find a row it has used before without reading the whole list again.
 */

/** Trang chính — a roof over a door. */
export function HomeIcon({ size = 18 }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
    >
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5.5 9.5V20h13V9.5" />
      <path d="M10 20v-5h4v5" />
    </svg>
  );
}

/** Điểm danh — a register page with a tick on it. */
export function ChecklistIcon({ size = 18 }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
    >
      <rect x="4" y="3.5" width="16" height="17" rx="2.5" />
      <path d="M8 9h4" />
      <path d="M8 13.5h3" />
      <polyline points="14 15 15.6 16.6 19 13" />
    </svg>
  );
}

/** Học viên — two people, because a roster is never one. */
export function PeopleIcon({ size = 18 }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
    >
      <circle cx="9.5" cy="8" r="3.2" />
      <path d="M3.5 19.5c0-3.2 2.7-5.2 6-5.2s6 2 6 5.2" />
      <path d="M16.5 5.2a3.2 3.2 0 0 1 0 6.1" />
      <path d="M18.2 14.8c1.5.8 2.3 2.4 2.3 4.2" />
    </svg>
  );
}

/**
 * Cài đặt — sliders, not a cog.
 *
 * A cog at 18px on a phone is a grey smudge: the teeth are sub-pixel and
 * what survives is a ring. Two labelled tracks stay legible at any size,
 * and they say something truer about this page — it holds choices, not
 * machinery.
 */
export function SlidersIcon({ size = 18 }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
    >
      <path d="M4 8h11" />
      <path d="M19 8h1" />
      <circle cx="17" cy="8" r="2.2" />
      <path d="M4 16h3" />
      <path d="M11 16h9" />
      <circle cx="9" cy="16" r="2.2" />
    </svg>
  );
}

/**
 * Nhật ký chỉnh sửa — a clock with an arrow going back round it.
 *
 * Not a scroll, not a list: the question this button answers is "what
 * happened to this child's attendance BEFORE now", and a clock running
 * backwards is the one glyph people already read that way. It sits on a row
 * next to the child's name, so it has to be legible at 18px — three strokes
 * and a hand, nothing finer.
 */
export function HistoryIcon({ size = 18 }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
    >
      <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1" />
      <polyline points="3 4 3 9 8 9" />
      <polyline points="12 7.5 12 12 15.5 13.8" />
    </svg>
  );
}

/**
 * Hiện mật khẩu — an eye.
 *
 * The glyph is the state of the FIELD, not the action: an open eye while the
 * password is hidden means "tap to see it". The pair below is the standard
 * reading everywhere else on a phone, so it is the one to copy rather than
 * to improve on — and the button carries an aria-label saying which of the
 * two things it will do, because the picture alone genuinely is ambiguous.
 */
export function EyeIcon({ size = 20 }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
    >
      <path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

/** Ẩn mật khẩu — the same eye, struck through. */
export function EyeOffIcon({ size = 20 }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
    >
      <path d="M10.6 6.1A9.9 9.9 0 0 1 12 6c6.4 0 10 6 10 6a18 18 0 0 1-3.1 3.9" />
      <path d="M6.3 7.8A17.7 17.7 0 0 0 2 12s3.6 6.5 10 6.5a10 10 0 0 0 4-.8" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
      <path d="M3 3l18 18" />
    </svg>
  );
}

/**
 * Quản lý huynh trưởng — a person with a badge.
 *
 * Not PeopleIcon, which already means "học viên" on the home screen and in
 * the menu. Two entries wearing the same glyph is worse than either of them
 * having no glyph at all: the icon stops being a way to find the row and
 * becomes something to read past. One figure (a person, not a crowd) plus
 * the badge that says this one is staff.
 */
export function BadgeIcon({ size = 18 }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
    >
      <circle cx="9" cy="7.5" r="3.4" />
      <path d="M3 20c0-3.4 2.7-5.6 6-5.6 1 0 2 .2 2.8.6" />
      <path d="M17.5 13.5l1.5 3 3 .4-2.2 2.1.5 3-2.8-1.5-2.8 1.5.5-3-2.2-2.1 3-.4Z" />
    </svg>
  );
}

/**
 * Cài đặt — a gear.
 *
 * The one glyph in this file chosen because everybody already knows it
 * rather than because it describes anything: a cog has nothing to do with a
 * theme or a language, and it is still what a thumb goes to when it wants
 * "the settings tab". SlidersIcon stays for the DISPLAY row inside that
 * screen, where it does describe what is behind it.
 *
 * A real toothed outline, not a circle with eight radial ticks around it.
 * The ticks were the cheaper drawing and at 22px on the tab bar they read as
 * a SUN — which is the glyph for light mode, sitting next to a settings
 * screen that contains a light/dark switch. A wrong icon in the right place
 * is worse than a plain one.
 */
export function GearIcon({ size = 18 }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
    >
      <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" />
      <path d="M19.1 14.4a1.5 1.5 0 0 0 .3 1.65l.05.06a1.8 1.8 0 1 1-2.55 2.55l-.06-.05a1.5 1.5 0 0 0-1.65-.3 1.5 1.5 0 0 0-.91 1.37v.17a1.8 1.8 0 1 1-3.6 0v-.09a1.5 1.5 0 0 0-.98-1.37 1.5 1.5 0 0 0-1.65.3l-.06.05A1.8 1.8 0 1 1 4.44 16.2l.05-.06a1.5 1.5 0 0 0 .3-1.65 1.5 1.5 0 0 0-1.37-.91h-.17a1.8 1.8 0 1 1 0-3.6h.09a1.5 1.5 0 0 0 1.37-.98 1.5 1.5 0 0 0-.3-1.65l-.05-.06A1.8 1.8 0 1 1 6.9 4.74l.06.05a1.5 1.5 0 0 0 1.65.3h.07a1.5 1.5 0 0 0 .91-1.37v-.17a1.8 1.8 0 1 1 3.6 0v.09a1.5 1.5 0 0 0 .91 1.37 1.5 1.5 0 0 0 1.65-.3l.06-.05a1.8 1.8 0 1 1 2.55 2.55l-.05.06a1.5 1.5 0 0 0-.3 1.65v.07a1.5 1.5 0 0 0 1.37.91h.17a1.8 1.8 0 1 1 0 3.6h-.09a1.5 1.5 0 0 0-1.37.91Z" />
    </svg>
  );
}

/**
 * Lớp học — a board on its stand.
 *
 * Not PeopleIcon and not BadgeIcon, which already carry thiếu nhi and huynh
 * trưởng one and two rows above it on the Quản lý hub. A class is the ROOM
 * those two lists hang off, not a third crowd of people, and three
 * person-shaped glyphs in a four-row list is a list you have to read the
 * words of.
 */
export function ClassroomIcon({ size = 18 }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
    >
      <rect x="3" y="3" width="18" height="13" rx="2.5" />
      <path d="M7 7.5h10M7 11.5h6" />
      <path d="M12 16v3M9 21l3-2 3 2" />
    </svg>
  );
}

/**
 * Niên khóa — a calendar, for the row that decides WHICH SUNDAYS exist at all.
 *
 * ChecklistIcon used to carry this row in the menu, which meant the year's
 * calendar and điểm danh itself wore the same glyph — see the note on
 * BadgeIcon for why that is worse than no icon.
 */
export function CalendarIcon({ size = 18 }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
    >
      <rect x="3" y="5" width="18" height="16" rx="2.5" />
      <path d="M3 10h18M8 3v4M16 3v4" />
      <path d="M7.5 14.5h.01M12 14.5h.01M16.5 14.5h.01" />
    </svg>
  );
}

/** Tài khoản — one person, no crowd and no badge. See BadgeIcon. */
export function UserIcon({ size = 18 }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
    >
      <circle cx="12" cy="8" r="3.8" />
      <path d="M4.5 20c0-3.8 3.4-6.2 7.5-6.2s7.5 2.4 7.5 6.2" />
    </svg>
  );
}

/**
 * Chẩn đoán hệ thống — a heartbeat line.
 *
 * The section is two probes and a token dump, read perhaps twice a year by
 * whoever runs the system. A pulse says "is it alive" without promising the
 * catechist who taps it anything they can act on.
 */
export function PulseIcon({ size = 18 }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
    >
      <path d="M2.5 12h4l2.5-6 4 12 2.5-6h6" />
    </svg>
  );
}

/**
 * The chevron at the end of a settings row — "there is a page behind this".
 *
 * ForwardArrow (a mirrored back arrow) is the home screen's door marker and
 * is deliberately a different, heavier shape. This one is a hairline: on a
 * grouped list of eight rows, eight bold arrows read as eight buttons.
 */
export function ChevronRightIcon({ size = 16 }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
    >
      <polyline points="9 5 16 12 9 19" />
    </svg>
  );
}
