import { useEffect, useState } from 'react';

/**
 * ════════════════════════════════════════════════════════════════
 *  IS THERE ROOM FOR THE TABLE? — THE ONE BREAKPOINT JS NEEDS
 * ════════════════════════════════════════════════════════════════
 *
 * Layout is CSS's job and stays in index.css; a component that measured the
 * window to pick a column count would be a second, contradictory copy of the
 * media queries. This exists for the one thing CSS cannot do: decide whether
 * a VIEW is offered at all.
 *
 * THE TABLE IS A LAPTOP AND TABLET-LANDSCAPE VIEW, AND NOWHERE ELSE. On a
 * phone it is not a worse option, it is a wrong one — six columns squeezed
 * into 390px means a horizontal scrollbar between a catechist's thumb and
 * the button that marks a child, in a churchyard, under time pressure. The
 * card walk exists precisely because that is the situation. So on a narrow
 * screen the table is not merely un-defaulted: it is not in the switcher,
 * because an option that is always the wrong choice is an option that costs
 * a decision and gives nothing back.
 *
 * WIDTH, NOT ORIENTATION. `(orientation: landscape)` is the tempting rule
 * and it is the wrong one: a phone turned sideways is landscape and still
 * 844px of nothing, while what actually decides this is whether six columns
 * fit. Width answers that directly.
 *
 * 900px puts the line where it belongs: an iPad in landscape is 1024 and
 * gets the table; the same iPad in portrait is 768 and does not; a phone in
 * either orientation is well under it.
 */
const WIDE = '(min-width: 900px)';

export function useIsWideScreen(): boolean {
  const [wide, setWide] = useState(
    () => typeof matchMedia === 'function' && matchMedia(WIDE).matches,
  );

  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const query = matchMedia(WIDE);
    const onChange = (event: MediaQueryListEvent) => setWide(event.matches);
    query.addEventListener('change', onChange);
    // Re-read on mount: the window can be resized — or a tablet rotated —
    // between the initial state and this effect running.
    setWide(query.matches);
    return () => query.removeEventListener('change', onChange);
  }, []);

  return wide;
}

/**
 * ════════════════════════════════════════════════════════════════
 *  IS THE BOTTOM TAB BAR ON SCREEN?
 * ════════════════════════════════════════════════════════════════
 *
 * The bar itself is shown and hidden by a media query in index.css — layout
 * is CSS's job, as above. This exists for the one decision CSS cannot make:
 * the MENU has to stop listing destinations once the bar is listing them,
 * and those rows are a JavaScript array, not a stylesheet.
 *
 * The breakpoint is 700px and it is duplicated in index.css. That is a
 * genuine cost and the alternative is worse: reading a custom property back
 * out of the computed style to feed matchMedia is a second, harder-to-find
 * copy of the same number. Both places carry a pointer to the other.
 */
const HAS_BOTTOM_NAV = '(max-width: 699.98px)';

export function useHasBottomNav(): boolean {
  const [compact, setCompact] = useState(
    () => typeof matchMedia === 'function' && matchMedia(HAS_BOTTOM_NAV).matches,
  );

  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const query = matchMedia(HAS_BOTTOM_NAV);
    const onChange = (event: MediaQueryListEvent) => setCompact(event.matches);
    query.addEventListener('change', onChange);
    setCompact(query.matches);
    return () => query.removeEventListener('change', onChange);
  }, []);

  return compact;
}
