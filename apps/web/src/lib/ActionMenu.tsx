import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ui } from './ui';

/**
 * ════════════════════════════════════════════════════════════════
 *  ONE BUTTON THAT HOLDS THE HOUSEKEEPING
 * ════════════════════════════════════════════════════════════════
 *
 * The attendance screen had four controls competing along the top — leave,
 * review, re-fetch, upload — none of which is the thing the catechist came to
 * do. Four evenly-weighted buttons around the one action that matters make
 * the screen read as a toolbar rather than as a class.
 *
 * WHAT DOES NOT GO IN HERE: anything that changes a child's attendance.
 * Marking, submitting and the two ways into marking stay on the screen, at
 * full size. A menu costs a tap and hides its contents until opened, which is
 * exactly right for things done once or twice a morning and exactly wrong for
 * the thing done thirty times.
 *
 * `badge` is the escape hatch for the one signal that must survive being
 * folded away: unsent edits. A count that only exists behind a closed menu is
 * a count nobody reads.
 */
export interface ActionMenuItem {
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
  disabled?: boolean;
  /** Right-aligned trailing text, e.g. how many edits are queued. */
  hint?: string;
  /**
   * Starts a new group — drawn as a heavier rule above the row.
   *
   * The menu now holds two kinds of thing: what this screen can do, and
   * where else you can go. Running them together as one list of eight makes
   * "Tải lại từ máy chủ" and "Cài đặt" look like the same sort of decision.
   * A rule costs one pixel and says they are not.
   */
  group?: boolean;
}

export function ActionMenu({
  items,
  badge,
  label = 'Menu',
}: {
  items: ActionMenuItem[];
  /** Shown on the closed button — the reason to open it. */
  badge?: string | null;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  /**
   * Close on a tap anywhere else, and on Escape.
   *
   * Listeners are attached only WHILE open. A menu that leaves a document
   * listener behind is the kind of thing that works fine and then eats every
   * tap on a screen it is no longer part of.
   */
  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={root} style={{ position: 'relative', flexShrink: 0 }}>
      <button
        style={{
          ...ui.roundIconButton,
          ...(badge
            ? { color: 'var(--warn)', borderColor: 'var(--warn-border)' }
            : null),
          ...(open ? { background: 'var(--accent-bg-strong)' } : null),
          width: badge ? 'auto' : 44,
          padding: badge ? '0 14px' : 0,
          gap: 6,
          borderRadius: badge ? 999 : '50%',
          fontSize: 15,
          fontWeight: 700,
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title={label}
        onClick={() => setOpen((v) => !v)}
      >
        <DotsIcon />
        {badge}
      </button>

      {open && (
        <div
          role="menu"
          className="pop"
          style={{
            position: 'absolute',
            top: 50,
            right: 0,
            zIndex: 20,
            /*
              max-content, not a min-width and hope.
              An absolutely positioned box shrinks to fit its CONTAINING
              BLOCK, and this one's containing block is the 44px button
              wrapper — so the panel fell back to the min-width and clipped
              the widest row ("Gửi lên máy chủ" + "1 chưa đồng bộ") by a few
              pixels, which reads as a rendering fault rather than as a hint
              that has run out of room. Sized to its content instead, and
              clamped so a long label on a 375px phone cannot push it off
              the left edge of the screen.
            */
            width: 'max-content',
            minWidth: 258,
            maxWidth: 'calc(100vw - 32px)',
            background: 'var(--menu-bg)',
            border: '1px solid var(--border)',
            borderRadius: 12,
            // Enough shadow to sit above the list behind it. The panel is
            // opaque on purpose: a translucent one over a roster of names is
            // unreadable in sunlight, which is where this app is used.
            boxShadow: 'var(--shadow-menu)',
            overflow: 'hidden',
          }}
        >
          {items.map((item, index) => (
            <button
              key={item.label}
              role="menuitem"
              disabled={item.disabled}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                width: '100%',
                minHeight: 48,
                padding: '10px 14px',
                background: 'transparent',
                border: 0,
                // Never on the first row: a rule above the top item reads as
                // a rendering fault, not as a grouping.
                borderTop:
                  item.group && index > 0 ? '1px solid var(--border)' : 0,
                borderBottom: '1px solid var(--divider)',
                font: 'inherit',
                fontSize: 15,
                fontWeight: 600,
                textAlign: 'left',
                color: item.disabled ? 'var(--fg-disabled)' : 'var(--fg)',
                cursor: item.disabled ? 'default' : 'pointer',
              }}
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
            >
              {item.icon && (
                <span
                  style={{
                    display: 'inline-flex',
                    color: item.disabled ? 'var(--fg-disabled)' : 'var(--accent)',
                  }}
                >
                  {item.icon}
                </span>
              )}
              {/* One line. A label that wraps around its own hint turns a
                  four-item menu into a paragraph. */}
              <span style={{ flex: 1, whiteSpace: 'nowrap' }}>{item.label}</span>
              {item.hint && (
                <span style={{ ...ui.subtle, flexShrink: 0 }}>{item.hint}</span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Three dots — the one glyph everyone already reads as "more actions". */
function DotsIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden
      focusable="false"
    >
      <circle cx="12" cy="5" r="2" />
      <circle cx="12" cy="12" r="2" />
      <circle cx="12" cy="19" r="2" />
    </svg>
  );
}
