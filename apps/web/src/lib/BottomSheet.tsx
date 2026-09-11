import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { CloseIcon } from './icons';
import { useT } from './i18n';
import { ui } from './ui';
import { useSheetDrag } from './use-swipe';

/**
 * ════════════════════════════════════════════════════════════════
 *  A PANEL THAT COMES UP FROM THE BOTTOM AND GOES BACK DOWN
 * ════════════════════════════════════════════════════════════════
 *
 * Used for the two things that are ABOUT ONE CHILD and end with the reader
 * back in the same list: confirming a correction to a closed sheet, and
 * reading that child's edit history.
 *
 * WHY NOT A PAGE. Both are opened from a row in a class of thirty. Navigating
 * away and back would lose the scroll position, the filter and the search
 * somebody typed — and both of these take about four seconds. The list must
 * still be there underneath, because the next thing the reader does is
 * almost always the next row.
 *
 * WHY NOT <dialog>. Its ::backdrop cannot be animated consistently across the
 * browsers in the parish, and `showModal()` has to be driven through a ref by
 * an effect — a second source of truth about whether this thing is open,
 * alongside the React state that already decides. The one thing <dialog>
 * gives for free is Escape, which is eleven lines below.
 *
 * FOCUS IS NOT TRAPPED, deliberately. A trap that is wrong is worse than none
 * — it strands a keyboard user inside a panel with no way out — and the two
 * users of this component put the focus on the first control themselves.
 */
export function BottomSheet({
  title,
  subtitle,
  onClose,
  children,
  footer,
}: {
  title: string;
  subtitle?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  /** The row of buttons, pinned under the content rather than scrolling with it. */
  footer?: ReactNode;
}) {
  const t = useT();

  /**
   * PULL IT DOWN BY THE HEADER AND IT GOES DOWN WITH THE FINGER.
   *
   * BY THE HEADER, not by the whole panel. The content below scrolls, and a
   * scroller hands every vertical gesture to the browser — which cancels the
   * drag halfway through. The grip and the title row have nothing to scroll,
   * so a pull there can only mean one thing; see useSheetDrag.
   */
  const drag = useSheetDrag(onClose);

  /**
   * ════════════════════════════════════════════════════════════════
   *  WHERE THE PULL WORKS DEPENDS ON WHETHER THERE IS ANYTHING TO SCROLL
   * ════════════════════════════════════════════════════════════════
   *
   * A vertical drag inside a scrolling area belongs to the scroller — the
   * browser takes it and cancels ours. So the content only keeps that claim
   * when it actually HAS somewhere to scroll:
   *
   *   fits on screen (the confirm sheet, a short history)
   *        → the whole panel comes away with the finger, which is what a hand
   *          expects when there is visibly nothing to scroll
   *   overflows (a long history)
   *        → the list scrolls under the finger and the header stays the
   *          handle, exactly as a native sheet behaves
   *
   * Measured rather than assumed: one component holds two very different
   * panels, and one of them changes height when its request arrives.
   * Re-measured on resize — a phone rotating, or the keyboard opening over
   * the reason box, moves this line.
   */
  const bodyRef = useRef<HTMLDivElement>(null);
  const [bodyScrolls, setBodyScrolls] = useState(false);

  useLayoutEffect(() => {
    const el = bodyRef.current;
    if (!el) return;

    const measure = () => setBodyScrolls(el.scrollHeight > el.clientHeight + 1);
    measure();

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    // The content too, not just the box: the box keeps its height while what
    // is inside it grows from "Đang tải…" to twelve entries.
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, [children]);

  /**
   * ESCAPE CLOSES IT, and the page behind it stops scrolling.
   *
   * The scroll lock is the part that matters on a phone: without it a flick
   * that starts on the dimmed area scrolls the register underneath, so the
   * reader closes the panel and finds the class thirty rows from where they
   * left it.
   */
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  return (
    <div
      className="sheet-backdrop"
      /*
        The dimmed area closes it — the gesture everybody already knows. Only
        on the backdrop ITSELF: without the target check a click that started
        inside the panel and ended on it (releasing the mouse after selecting
        text, say) would close the panel and throw away a half-typed reason.
      */
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      /*
        The dim fades as the panel is pulled away, so the page underneath is
        already coming back before the finger lifts. Without it the sheet
        slides off a backdrop that stays just as dark, and the gesture reads
        as moving something rather than as closing it.
      */
      style={
        drag.offset
          ? { background: `rgba(0, 0, 0, ${Math.max(0.12, 0.5 - drag.offset / 700)})` }
          : undefined
      }
    >
      <section
        className="sheet-panel"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-dragging={drag.dragging ? '' : undefined}
        style={{
          transform: drag.offset ? `translateY(${drag.offset}px)` : undefined,
        }}
      >
        {/*
          THE HANDLE. `touch-action: none` is what makes the drag possible at
          all — with anything else the browser claims the vertical gesture for
          scrolling and cancels it (see useSheetDrag). Nothing here scrolls, so
          nothing is lost by claiming it.

          Not a control: it carries no role and no label. The panel already
          has a close button and Escape, and announcing a drag handle to a
          screen reader offers a gesture that cannot be performed there.
        */}
        <div className="sheet-handle" {...drag.handlers}>
          <div className="sheet-grip" aria-hidden />

          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <b style={{ fontSize: 17 }}>{title}</b>
              {subtitle && (
                <div style={{ ...ui.subtle, marginTop: 2 }}>{subtitle}</div>
              )}
            </div>
          </div>
        </div>

        {/* The one part that scrolls, so the drag above never has to fight it. */}
        <div
          ref={bodyRef}
          className="sheet-body"
          {...(bodyScrolls ? null : drag.handlers)}
          style={{ touchAction: bodyScrolls ? 'pan-y' : 'none' }}
        >
          {children}
        </div>

        {footer && (
          <div
            style={{
              display: 'flex',
              gap: 8,
              marginTop: 16,
              flexWrap: 'wrap',
            }}
          >
            {footer}
          </div>
        )}
      </section>
    </div>
  );
}
