import type { CSSProperties } from 'react';

/**
 * Inline styles, as before. No CSS framework: every dependency added now is
 * one the person taking this over later has to learn.
 *
 * THE SHAPES CHANGED ONCE, HERE. The chrome is monochrome now — one filled
 * black (white on dark) block for the primary action, grey pills for
 * everything secondary, hairline borders, and corners rounded hard: 999 on
 * anything the size of a button, 12–16 on the surfaces under them. Nothing
 * about WHICH control appears where changed; only its radius and its tint,
 * and the tint is a token defined in index.css.
 *
 * WHAT CHANGED WITH DARK MODE: not one shape here, only the colours. Every
 * hex has become a `var(--token)` defined in index.css — an inline style can
 * READ a custom property even though it cannot DECLARE one, so the theme
 * switches without a single component knowing it happened. Nothing in this
 * file names a colour any more, which is the point: there is exactly one
 * place to look when a shade is wrong, and it is not here.
 *
 * `page` has left this file entirely. A page needs a media query to grow on
 * a desktop, and a media query is the other thing an inline style cannot
 * express — so it is the `.page` class in index.css and screens carry
 * `className="page"` instead of `style={ui.page}`.
 */
export const ui = {
  label: { display: 'block', marginTop: 12, fontWeight: 600 },
  input: {
    width: '100%',
    padding: '10px 12px',
    fontSize: 16, // 16px stops iOS Safari from zooming when the field focuses
    // Explicit, not inherited: an unstyled control keeps the browser's own
    // white-on-black defaults, which on a dark page is a white slot in the
    // middle of a dark card.
    color: 'var(--fg)',
    background: 'var(--bg-raised)',
    border: '1px solid var(--border-strong)',
    borderRadius: 12,
    boxSizing: 'border-box',
  },
  button: {
    marginTop: 20,
    width: '100%',
    padding: '12px 16px',
    fontSize: 16,
    fontWeight: 600,
    color: 'var(--primary-fg)',
    background: 'var(--primary)',
    border: 0,
    borderRadius: 12,
    cursor: 'pointer',
  },
  error: { color: 'var(--danger)', marginTop: 6, fontSize: 14 },

  /**
   * Red, for the one button that THROWS WORK AWAY.
   *
   * Tinted rather than solid: it sits on the card a catechist passes thirty
   * times a morning, and a solid red block there would read as an alarm
   * about the child rather than as an action about the record. The word and
   * the border carry the warning; the weight is left to the status buttons,
   * which are what the screen is actually for.
   */
  dangerButton: {
    minHeight: 36,
    padding: '6px 12px',
    fontSize: 14,
    fontWeight: 700,
    color: 'var(--danger)',
    background: 'var(--danger-bg)',
    border: '1px solid var(--danger-border)',
    borderRadius: 999,
    cursor: 'pointer',
  },
  card: {
    background: 'var(--bg-raised)',
    border: '1px solid var(--border)',
    borderRadius: 16,
    padding: 16,
    marginTop: 16,
  },
  /**
   * THE GREY PILL. Fully rounded, no hue, a hairline border — the secondary
   * control in the look this borrows from, and the shape the ⋮ button, the
   * back button and the row actions all resolve to as well. It reads as
   * "another thing you may press" without competing with the one filled
   * black block on the screen.
   */
  secondaryButton: {
    marginTop: 0,
    width: 'auto',
    padding: '8px 16px',
    fontSize: 15,
    fontWeight: 600,
    color: 'var(--accent)',
    background: 'var(--accent-bg)',
    border: '1px solid var(--accent-border)',
    borderRadius: 999,
    cursor: 'pointer',
  },
  /**
   * An icon-only action — BORDERLESS.
   *
   * No box, because these two sit on the same line as a real button and two
   * outlined pills of different widths next to each other read as a row of
   * mismatched controls. The glyph alone is enough here: it is the only pair
   * of icons in the app and it never moves.
   *
   * Still 44px tall. The touch target is not the drawing — dropping to the
   * height of the glyph is the classic mis-tap on a phone held one-handed,
   * and it is invisible in a screenshot.
   *
   * Icons are used ONLY for the two data actions (tải lại / gửi lên).
   * Anything that changes a child's attendance keeps its words: a glyph is a
   * guess until you have tapped it once, and "tap it and find out" is not an
   * acceptable way to learn what a button does to a register.
   */
  iconButton: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minWidth: 44,
    height: 44,
    padding: '0 6px',
    fontSize: 15,
    fontWeight: 700,
    color: 'var(--accent)',
    background: 'transparent',
    border: 0,
    borderRadius: 999,
    cursor: 'pointer',
  },

  /**
   * A round icon button — used for stepping between children, and only there.
   *
   * Circular because it is a NUDGE, not a decision: the four status buttons
   * on the same card are big rectangles saying what they do, and the two
   * things that merely move you along should not compete with them. Round,
   * small, and the same size whichever way they point.
   *
   * 44px, and the disabled one is still RENDERED (faded) rather than removed:
   * dropping the "Em trước" button on the first child would slide "Em sau"
   * under the thumb that had just been reaching for it.
   */
  roundIconButton: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 44,
    height: 44,
    padding: 0,
    color: 'var(--accent)',
    background: 'var(--accent-bg)',
    border: '1px solid var(--accent-border)',
    borderRadius: '50%',
    cursor: 'pointer',
  },

  /** secondaryButton, laid out to hold the arrow glyph beside its label. */
  backButton: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    marginTop: 0,
    width: 'auto',
    padding: '8px 16px 8px 12px',
    fontSize: 15,
    fontWeight: 600,
    color: 'var(--accent)',
    background: 'var(--accent-bg)',
    border: '1px solid var(--accent-border)',
    borderRadius: 999,
    cursor: 'pointer',
  },

  /**
   * 44px minimum. This is tapped a thousand times a morning by someone
   * holding a phone in one hand and a class list in the other; anything
   * smaller than Apple's touch-target minimum produces mis-taps, and a
   * mis-tap here marks the wrong child absent.
   */
  row: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    width: '100%',
    // width:100% PLUS horizontal padding overflows the card by 20px under
    // the default content-box, which pushes the status tag past the section's
    // overflow:hidden edge and clips it. A <button> hid this for a while;
    // switching the row to a <div> did not cause the bug, it revealed it.
    boxSizing: 'border-box',
    minHeight: 52,
    padding: '10px',
    background: 'transparent',
    border: 0,
    // The divider between rows. It stays: thirty two-line entries with no
    // separation is a wall of text, and the eye needs to know where one
    // child ends and the next begins when scanning at arm's length.
    borderBottom: '1px solid var(--divider)',
    textAlign: 'left',
    cursor: 'pointer',
    font: 'inherit',
    color: 'inherit',
  },
  /**
   * maxWidth plus wrapping, not a fixed width: "Vắng không phép" is fifteen
   * characters and a 375px phone is the target device. Letting the chip grow
   * pushes the row off-screen and the name column with it.
   */
  chip: {
    flexShrink: 0,
    minWidth: 88,
    maxWidth: 132,
    minHeight: 44,
    padding: '6px 10px',
    fontSize: 13,
    lineHeight: 1.25,
    fontWeight: 700,
    borderRadius: 12,
    border: '1px solid transparent',
    cursor: 'pointer',
    whiteSpace: 'normal',
  },
  /**
   * The same colours as `chip`, but as a LABEL rather than a control.
   *
   * `chip` carries a 44px minimum because it is tapped. Reusing it to show a
   * status inside a row that is ITSELF the button produced a big outlined
   * pill that looks pressable and is not — the row swallows the tap, so the
   * one thing on it that looks like a button is the one thing that is not.
   */
  statusTag: {
    flexShrink: 0,
    maxWidth: 132,
    padding: '4px 10px',
    fontSize: 12.5,
    lineHeight: 1.3,
    fontWeight: 700,
    borderRadius: 999,
    border: '1px solid transparent',
    whiteSpace: 'normal',
    textAlign: 'center',
  },

  /**
   * The "chưa đồng bộ" treatment, as one token used everywhere it applies:
   * the card, and the rows in both lists. Amber, never red — nothing is
   * WRONG, the data simply has not left this phone yet, and crying wolf
   * about the ordinary state of every mark made before the WiFi comes back
   * would teach people to ignore the colour.
   */
  unsyncedSurface: {
    background: 'var(--warn-bg)',
    borderColor: 'var(--warn-border)',
  },

  /**
   * A small icon action inside a list row — BORDERLESS, like the two in the
   * header. The row it sits in is already tinted amber; boxing the icons as
   * well turns one signal into three competing ones.
   */
  rowIconButton: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    width: 36,
    height: 36,
    padding: 0,
    background: 'transparent',
    border: 0,
    borderRadius: '50%',
    cursor: 'pointer',
  },

  subtle: { color: 'var(--fg-muted)', fontSize: 13 },
  banner: {
    padding: '10px 12px',
    borderRadius: 12,
    fontSize: 14,
    marginTop: 12,
  },

  /** The three banner tints, as whole styles rather than loose colours. */
  infoBanner: { background: 'var(--info-bg)', color: 'var(--info-fg)' },
  warnBanner: { background: 'var(--warn-bg)', color: 'var(--warn-fg)' },
  dangerBanner: { background: 'var(--danger-bg)', color: 'var(--danger-strong)' },
  neutralBanner: { background: 'var(--bg-sunken)', color: 'var(--fg-soft)' },

  /** A confirmation step that appears in the flow of the page. */
  confirmCard: {
    background: 'var(--warn-bg)',
    borderColor: 'var(--warn-border-strong)',
  },

  /** Text that acts as a link inside a sentence. */
  linkButton: {
    background: 'none',
    border: 0,
    padding: 0,
    font: 'inherit',
    color: 'var(--accent)',
    textDecoration: 'underline',
    cursor: 'pointer',
  },
} satisfies Record<string, CSSProperties>;

/**
 * One colour per status, used by the chip, the tag, the table and the summary
 * strip alike. Deliberately not a red/green pair: "vắng có phép" and "vắng
 * không phép" carry very different weight for a parent, and a catechist
 * scanning the list at arm's length has to be able to tell them apart at a
 * glance.
 *
 * The values are token NAMES, resolved by the browser per theme — which is
 * why the dark palette can lighten a status's text without touching a single
 * component. The four keys are the AttendanceStatus values; the map is
 * deliberately not typed to that enum so that the profile screen can look up
 * a status it received as a plain string from the server.
 */
export interface StatusColour {
  bg: string;
  fg: string;
  border: string;
}

export const STATUS_COLOR: Record<string, StatusColour> = {
  PRESENT: {
    bg: 'var(--st-present-bg)',
    fg: 'var(--st-present-fg)',
    border: 'var(--st-present-border)',
  },
  LATE: {
    bg: 'var(--st-late-bg)',
    fg: 'var(--st-late-fg)',
    border: 'var(--st-late-border)',
  },
  ABSENT_EXCUSED: {
    bg: 'var(--st-excused-bg)',
    fg: 'var(--st-excused-fg)',
    border: 'var(--st-excused-border)',
  },
  ABSENT: {
    bg: 'var(--st-absent-bg)',
    fg: 'var(--st-absent-fg)',
    border: 'var(--st-absent-border)',
  },
};

/**
 * ════════════════════════════════════════════════════════════════
 *  LOOK A STATUS UP WITHOUT BEING ABLE TO CRASH
 * ════════════════════════════════════════════════════════════════
 *
 * `STATUS_COLOR[x]` is a `Record<string, …>`, so TypeScript hands back a
 * `StatusColour` for ANY string and never mentions that the four keys are
 * the only ones there. Every screen then wrote `colour.bg` — and when `x`
 * was a status the table did not have, that read threw and took the whole
 * screen down to a blank white page.
 *
 * It was not hypothetical. Rows cached before `LATE_EXCUSED` and
 * `LATE_UNEXCUSED` were merged away (decision #6b) sat in IndexedDB with
 * statuses this table has never had, and the class list died on them. The
 * data is repaired by version 3 in offline-db.ts; this is the other half —
 * a status arriving from storage or from a newer server must never again be
 * able to blank a register.
 *
 * The fallback is AMBER, the app's "something is not settled" colour, and it
 * is deliberately not one of the four: showing an unknown status in the
 * green of "có mặt" would be worse than showing nothing.
 */
const UNKNOWN_STATUS: StatusColour = {
  bg: 'var(--warn-bg)',
  fg: 'var(--warn-fg)',
  border: 'var(--warn-border)',
};

/** Use this wherever the status came from the DATABASE or the SERVER. */
export function statusColor(status: string | null | undefined): StatusColour {
  return (status && STATUS_COLOR[status]) || UNKNOWN_STATUS;
}
