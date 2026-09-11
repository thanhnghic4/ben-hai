import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

/**
 * ════════════════════════════════════════════════════════════════
 *  FLICK SIDEWAYS TO MOVE TO THE NEXT CHILD
 * ════════════════════════════════════════════════════════════════
 *
 * The card walk is used one-handed, with a phone in one hand and a class
 * list in the other, thirty times a morning. Reaching a thumb up to a 44px
 * arrow at the bottom of the screen is the slowest thing on it; a flick is
 * the gesture the device already teaches everywhere else.
 *
 * THE ARROWS STAY. This is an accelerator, not a replacement: a gesture is
 * invisible until somebody discovers it, it is unusable with a stylus or a
 * gloved hand, and it is the wrong thing to be the only way to reach the
 * next child in a register.
 *
 * FOUR THINGS IT MUST NOT BREAK, and how each is handled:
 *
 *  1. VERTICAL SCROLLING. The gesture is undecided until the finger has
 *     moved far enough to say which way it meant; a mostly-vertical move
 *     abandons the swipe for the rest of that touch and never comes back.
 *     `touch-action: pan-y` on the element tells the browser the same thing,
 *     so it keeps scrolling natively instead of waiting on JavaScript.
 *
 *  2. MARKING THE WRONG CHILD. A finger that travels across the four status
 *     buttons still ends in a `click` on whichever one it lifted over. That
 *     click is swallowed for the rest of the gesture once a swipe has
 *     committed — see `suppressClick`. Without it the flick that moves to
 *     the next child also marks the last one.
 *
 *  3. TYPING IN THE NOTE. A gesture that starts inside a text field is not a
 *     swipe: it is somebody moving the caret or selecting a word.
 *
 *  4. A MOUSE. Only `pointerType === 'touch'` is tracked. Dragging a card
 *     with a mouse is not a gesture anybody expects, and listening for it
 *     fights text selection on the desktop for no benefit — the desktop has
 *     the arrows, the switcher and the table.
 */

/** How far a finger must travel before the card actually changes. */
const COMMIT_PX = 64;

/** How far it must travel before the gesture commits to being horizontal. */
const DECIDE_PX = 10;

type Axis = 'undecided' | 'horizontal' | 'abandoned';

export interface SwipeBinding {
  /** Spread onto the element that should respond to the gesture. */
  handlers: {
    onPointerDown: (event: ReactPointerEvent) => void;
    onPointerMove: (event: ReactPointerEvent) => void;
    onPointerUp: (event: ReactPointerEvent) => void;
    onPointerCancel: (event: ReactPointerEvent) => void;
    onClickCapture: (event: { stopPropagation: () => void; preventDefault: () => void }) => void;
  };
  /**
   * How far the finger has dragged, in pixels — negative is leftwards.
   * Zero whenever no horizontal gesture is in progress, so a component can
   * translate itself by this without any state of its own.
   */
  offset: number;
  /** True while a horizontal drag is being tracked. Drives the snap-back. */
  dragging: boolean;
}

export function useHorizontalSwipe({
  onSwipeLeft,
  onSwipeRight,
}: {
  /** Finger travels leftwards — the NEXT item, as the eye reads. */
  onSwipeLeft: (() => void) | null;
  /** Finger travels rightwards — the PREVIOUS item. */
  onSwipeRight: (() => void) | null;
}): SwipeBinding {
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);

  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const axis = useRef<Axis>('undecided');
  /**
   * Set the moment a swipe commits and cleared by the click that follows.
   * A ref rather than state: it has to be readable by the click handler in
   * the same tick, before React has re-rendered anything.
   */
  const suppressClick = useRef(false);

  const reset = () => {
    start.current = null;
    axis.current = 'undecided';
    setOffset(0);
    setDragging(false);
  };

  return {
    offset,
    dragging,
    handlers: {
      onPointerDown: (event) => {
        if (event.pointerType !== 'touch') return;
        // Point 3: a gesture that begins in a field belongs to the field.
        const target = event.target as HTMLElement | null;
        if (target?.closest('input, textarea, select')) return;

        start.current = { x: event.clientX, y: event.clientY, id: event.pointerId };
        axis.current = 'undecided';
        suppressClick.current = false;
      },

      onPointerMove: (event) => {
        const from = start.current;
        if (!from || event.pointerId !== from.id) return;
        if (axis.current === 'abandoned') return;

        const dx = event.clientX - from.x;
        const dy = event.clientY - from.y;

        if (axis.current === 'undecided') {
          if (Math.abs(dy) > DECIDE_PX && Math.abs(dy) >= Math.abs(dx)) {
            // Point 1: they are scrolling. Stay out of the way for the rest
            // of this touch rather than re-deciding on every frame.
            axis.current = 'abandoned';
            return;
          }
          if (Math.abs(dx) <= DECIDE_PX) return;
          axis.current = 'horizontal';
          setDragging(true);
        }

        /**
         * A swipe with nowhere to go still MOVES, but only a third as far.
         * The resistance is the answer to "why did nothing happen?" — it
         * says the gesture was understood and there is simply nothing that
         * way, which a card that refused to budge at all does not.
         *
         * The attendance card walk passes both callbacks and so never takes
         * this path; it is here for any caller whose list has real ends.
         */
        const blocked = dx < 0 ? !onSwipeLeft : !onSwipeRight;
        setOffset(blocked ? dx / 3 : dx);
      },

      onPointerUp: (event) => {
        const from = start.current;
        if (!from || event.pointerId !== from.id) return reset();

        const dx = event.clientX - from.x;
        if (axis.current === 'horizontal' && Math.abs(dx) >= COMMIT_PX) {
          const go = dx < 0 ? onSwipeLeft : onSwipeRight;
          if (go) {
            // Point 2: the click this gesture is about to produce is not a
            // tap and must not be treated as one.
            suppressClick.current = true;
            go();
          }
        }
        reset();
      },

      onPointerCancel: reset,

      onClickCapture: (event) => {
        if (!suppressClick.current) return;
        suppressClick.current = false;
        event.stopPropagation();
        event.preventDefault();
      },
    },
  };
}

/**
 * ════════════════════════════════════════════════════════════════
 *  DRAG THE BOTTOM SHEET DOWN TO CLOSE IT
 * ════════════════════════════════════════════════════════════════
 *
 * The panel must come away with the finger. A sheet that rises from the
 * bottom edge but can only be dismissed by a button is a sheet that LOOKS
 * draggable and is not — and the first thing anybody does with one is pull it
 * down, which on every other app they own is how it closes.
 *
 * ═══ THE TWO THINGS THAT MADE THE FIRST VERSION OF THIS DO NOTHING ═══
 *
 * Both are invisible in a synthetic test that dispatches every event at the
 * same element, and both break it completely in a real hand:
 *
 *  A. POINTER CAPTURE. Pointer events go to whatever is UNDER the pointer,
 *     not to whoever saw `pointerdown`. Drag 80px down and the finger has
 *     left the strip it started on — the moves land on the page behind and
 *     the panel simply stops following, halfway down, until it is let go.
 *     `setPointerCapture` binds the whole gesture to the element that began
 *     it. This is the one line the whole feature rests on.
 *
 *  B. `touch-action`. The panel is a scroller, and a scroller with
 *     `touch-action: pan-y` hands EVERY vertical gesture to the browser's
 *     own scrolling — which then fires `pointercancel` and takes the drag
 *     away. So the drag lives on a HANDLE with `touch-action: none` (the
 *     grip and the title row, exactly where a native sheet is dragged from),
 *     and the content underneath keeps scrolling natively. Grabbing the
 *     handle can only ever mean "move this panel"; there is nothing else
 *     there to scroll, which is what makes the whole gesture unambiguous.
 *
 * THE MOUSE IS INCLUDED HERE, unlike the card walk. Dragging a card sideways
 * with a mouse is nothing anybody expects, but dragging a panel by its
 * header is what every window on a desktop does — and refusing it makes the
 * gesture untestable and unusable for anyone on a laptop.
 *
 * DOWNWARD ONLY: `Math.max(0, dy)`. A sheet already resting on the bottom
 * edge has nowhere to go upwards, and lifting it into the middle of the
 * screen would say it could.
 */
const SHEET_COMMIT_PX = 96;

/** px per millisecond — roughly "a flick", not "a slow drag that changed its mind". */
const SHEET_COMMIT_VELOCITY = 0.6;

export interface SheetDragBinding {
  /** Spread onto the HANDLE — the grip and title row, not the whole panel. */
  handlers: {
    onPointerDown: (event: ReactPointerEvent) => void;
    onPointerMove: (event: ReactPointerEvent) => void;
    onPointerUp: (event: ReactPointerEvent) => void;
    onPointerCancel: (event: ReactPointerEvent) => void;
  };
  /** How far down the panel has been pulled, in px. Never negative. */
  offset: number;
  /** True while a finger is on it — the caller turns its transition off. */
  dragging: boolean;
}

export function useSheetDrag(onDismiss: () => void): SheetDragBinding {
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);

  const start = useRef<{ y: number; id: number; at: number } | null>(null);

  const reset = () => {
    start.current = null;
    setOffset(0);
    setDragging(false);
  };

  return {
    offset,
    dragging,
    handlers: {
      onPointerDown: (event) => {
        // The middle and right buttons are not a drag. `button === 0` is the
        // primary one for a mouse and always 0 for a finger.
        if (event.button !== 0) return;

        /*
          A gesture that begins in a field belongs to the field — somebody is
          moving a caret or selecting a word in the reason box, not dismissing
          the panel. It matters because these handlers are also spread on the
          body of a sheet short enough not to scroll.
        */
        const target = event.target as HTMLElement | null;
        if (target?.closest('input, textarea, select')) return;

        const handle = event.currentTarget as HTMLElement;

        /**
         * (A) above. Without this the panel stops following the moment the
         * finger leaves the handle — which is immediately, since the point of
         * the gesture is to move the handle out from under it.
         *
         * Guarded: a synthetic event, or a pointer id the browser has already
         * released, throws here, and an exception in a pointerdown handler
         * would take the whole gesture down with it.
         */
        try {
          handle.setPointerCapture(event.pointerId);
        } catch {
          // Capture is an optimisation of correctness, not a precondition —
          // the drag still tracks while the pointer stays over the handle.
        }

        start.current = { y: event.clientY, id: event.pointerId, at: Date.now() };
        setOffset(0);
      },

      onPointerMove: (event) => {
        const from = start.current;
        if (!from || event.pointerId !== from.id) return;

        const dy = event.clientY - from.y;

        if (!dragging) {
          // Under the threshold this is a tap on the header, or a hand that
          // has not moved yet. Nothing moves until it is clearly a drag.
          if (dy <= DECIDE_PX) return;
          setDragging(true);
        }

        setOffset(Math.max(0, dy));
      },

      onPointerUp: (event) => {
        const from = start.current;
        if (!from || event.pointerId !== from.id) return reset();

        const dy = event.clientY - from.y;
        const velocity = dy / Math.max(1, Date.now() - from.at);

        if (dy >= SHEET_COMMIT_PX || (dy > DECIDE_PX && velocity >= SHEET_COMMIT_VELOCITY)) {
          /*
            Reset FIRST. The panel unmounts on dismissal, so the state set
            here would be set on nothing — and if the caller keeps it mounted
            (an animation, a confirmation), it must not come back holding the
            offset it was dragged to.
          */
          reset();
          onDismiss();
          return;
        }
        reset();
      },

      onPointerCancel: reset,
    },
  };
}
