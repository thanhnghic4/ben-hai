import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

/**
 * ════════════════════════════════════════════════════════════════
 *  LIGHT / DARK — THREE CHOICES, NOT TWO
 * ════════════════════════════════════════════════════════════════
 *
 * 'system' is the DEFAULT and it is a real third state, not "light with a
 * fallback". A phone on the automatic schedule flips itself at sunset; an
 * app that stored 'light' the first time it read the system would then be
 * the one bright rectangle on a dark phone at seven in the evening, in a
 * church, with no way back except a setting the user has to go and find.
 *
 * The choice is a device preference, so it lives in localStorage rather than
 * on the account: the same catechist has a phone they use in the churchyard
 * and, sometimes, a desktop in the parish office, and those two want
 * different answers.
 *
 * All the colour lives in index.css. This module only writes one attribute
 * on <html> and lets the cascade do the rest — which is why a screen can be
 * re-themed without re-rendering, and why nothing here needs to know a
 * single hex value.
 */
export type ThemeChoice = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'benhai-theme';

/** What the choice RESOLVES to right now — never 'system'. */
export type ResolvedTheme = 'light' | 'dark';

interface ThemeValue {
  choice: ThemeChoice;
  resolved: ResolvedTheme;
  setChoice: (choice: ThemeChoice) => void;
}

const ThemeContext = createContext<ThemeValue | null>(null);

function readStored(): ThemeChoice {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw === 'light' || raw === 'dark' ? raw : 'system';
  } catch {
    // Private mode, or storage disabled by policy. Not a reason to fail to
    // render — the system default is a perfectly good answer.
    return 'system';
  }
}

function systemPrefersDark(): boolean {
  return (
    typeof matchMedia === 'function' &&
    matchMedia('(prefers-color-scheme: dark)').matches
  );
}

/**
 * The colour behind the iOS status bar and the Android title bar.
 *
 * Left alone, it keeps whatever index.html declared — a navy strip above a
 * black page in dark mode, which looks like a rendering fault rather than a
 * design. Read from the live stylesheet instead of repeating a hex here, so
 * the two can never drift apart.
 */
function syncBrowserChrome(resolved: ResolvedTheme) {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (!(meta instanceof HTMLMetaElement)) return;
  const surface = getComputedStyle(document.documentElement)
    .getPropertyValue(resolved === 'dark' ? '--bg' : '--primary')
    .trim();
  if (surface) meta.content = surface;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [choice, setChoiceState] = useState<ThemeChoice>(readStored);
  const [systemDark, setSystemDark] = useState(systemPrefersDark);

  /**
   * Follow the system while the choice is 'system'. The listener is attached
   * unconditionally — the value is cheap to track and cannot go stale this
   * way, whereas re-subscribing on every change of `choice` is one more
   * thing to get wrong for a preference that changes twice a year.
   */
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const query = matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  const resolved: ResolvedTheme =
    choice === 'system' ? (systemDark ? 'dark' : 'light') : choice;

  useEffect(() => {
    // 'system' removes the attribute rather than writing it, so the
    // prefers-color-scheme block in index.css is allowed to apply. Writing
    // data-theme="system" would match neither rule and give a half-themed page.
    if (choice === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = choice;
    syncBrowserChrome(resolved);
  }, [choice, resolved]);

  const setChoice = useCallback((next: ThemeChoice) => {
    setChoiceState(next);
    try {
      if (next === 'system') localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // The theme still applies for this session; only the memory is lost.
    }
  }, []);

  const value = useMemo(
    () => ({ choice, resolved, setChoice }),
    [choice, resolved, setChoice],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useTheme must be used inside <ThemeProvider>');
  return value;
}
