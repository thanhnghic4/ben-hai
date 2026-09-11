import type { CSSProperties, ReactNode } from 'react';
import { useI18n, type Lang, type MessageKey } from './i18n';
import { useTheme, type ThemeChoice } from './theme';
import { ui } from './ui';

/**
 * ════════════════════════════════════════════════════════════════
 *  LOOK AND LANGUAGE — TWO SEGMENTED CONTROLS, NOT A SETTINGS PAGE
 * ════════════════════════════════════════════════════════════════
 *
 * Both choices are shown in full rather than hidden behind a dropdown or a
 * cycling button. There are three options and two options; a `<select>`
 * would hide them behind a tap, and a button that cycles through states is
 * the control nobody can predict — you press it to find out where you end
 * up, which is a poor way to discover you have just switched the app into a
 * language you cannot read.
 *
 * WHICH IS SELECTED IS NEVER CARRIED BY COLOUR ALONE. The selected segment
 * is filled AND outlined AND `aria-pressed`; a filled blue pill against an
 * unfilled one is the kind of distinction that vanishes for a red-green
 * colour-blind reader on a phone in sunlight.
 *
 * It appears on the login screen and on the home screen — before sign-in on
 * purpose. Somebody who cannot read Vietnamese has to be able to switch the
 * app to English while looking at the login form, not after getting through
 * it.
 */
export function DisplaySettings({ compact = false }: { compact?: boolean }) {
  const { lang, setLang, t } = useI18n();
  const { choice, setChoice } = useTheme();

  const themeOptions: { value: ThemeChoice; label: MessageKey }[] = [
    { value: 'system', label: 'settings.theme.system' },
    { value: 'light', label: 'settings.theme.light' },
    { value: 'dark', label: 'settings.theme.dark' },
  ];
  const langOptions: { value: Lang; label: MessageKey }[] = [
    { value: 'vi', label: 'settings.lang.vi' },
    { value: 'en', label: 'settings.lang.en' },
  ];

  const body = (
    <div
      style={{
        display: 'grid',
        gap: 12,
        // Side by side once there is room for both without either wrapping.
        gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
      }}
    >
      <Segmented
        legend={t('settings.theme')}
        options={themeOptions.map((o) => ({
          value: o.value,
          label: t(o.label),
          selected: o.value === choice,
          onSelect: () => setChoice(o.value),
        }))}
      />
      <Segmented
        legend={t('settings.language')}
        options={langOptions.map((o) => ({
          value: o.value,
          /*
            Each language is named IN ITSELF — "Tiếng Việt", "English" —
            never translated into the language currently showing. Someone
            switching away from a language they cannot read is looking for
            the word they DO recognise, and "Tiếng Anh" is not it.
          */
          label: t(o.label),
          selected: o.value === lang,
          onSelect: () => setLang(o.value),
        }))}
      />
    </div>
  );

  // On the login screen there is no card to sit in and nothing to head it.
  if (compact) return body;

  return (
    <section style={ui.card}>
      <b>{t('settings.title')}</b>
      <div style={{ marginTop: 10 }}>{body}</div>
    </section>
  );
}

interface Option {
  value: string;
  label: ReactNode;
  selected: boolean;
  onSelect: () => void;
}

function Segmented({ legend, options }: { legend: string; options: Option[] }) {
  return (
    <fieldset style={fieldset}>
      <legend style={{ ...ui.subtle, padding: 0, marginBottom: 4 }}>{legend}</legend>
      <div
        role="group"
        style={{
          display: 'flex',
          gap: 4,
          padding: 4,
          background: 'var(--bg-sunken)',
          border: '1px solid var(--border)',
          borderRadius: 999,
        }}
      >
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={option.selected}
            style={{
              flex: 1,
              // 40, not 44: this is a preference set once, not a control
              // tapped across a class register, and two of these stacked at
              // 44 push the login form off a small phone.
              minHeight: 40,
              padding: '6px 10px',
              fontSize: 14,
              fontWeight: 700,
              borderRadius: 999,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              background: option.selected ? 'var(--primary)' : 'transparent',
              color: option.selected ? 'var(--primary-fg)' : 'var(--fg-soft)',
              border: option.selected
                ? '1px solid var(--primary)'
                : '1px solid transparent',
            }}
            onClick={option.onSelect}
          >
            {option.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** A <fieldset> for the grouping semantics only — none of its own chrome. */
const fieldset: CSSProperties = {
  minWidth: 0,
  margin: 0,
  padding: 0,
  border: 0,
};
