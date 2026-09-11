import { useState, type FormEvent } from 'react';
import { loginSchema } from '@benhai/shared';
import { api, setAccessToken, ApiError, type FieldIssue } from '../lib/api';
import { DisplaySettings } from '../lib/DisplaySettings';
import { EyeIcon, EyeOffIcon } from '../lib/icons';
import { useT } from '../lib/i18n';
import { ui } from '../lib/ui';

export interface SessionUser {
  id: string;
  personId: string;
  /**
   * null when the session was RESTORED from the refresh cookie rather than
   * typed in — the username was never sent back, and the screen says so in
   * whichever language is showing. See App.tsx.
   */
  username: string | null;
  role: string;
  mustChangePassword: boolean;
  isAdmin: boolean;
}

interface LoginResponse {
  accessToken: string;
  user: SessionUser;
}

export function LoginScreen({ onSuccess }: { onSuccess: (u: SessionUser) => void }) {
  const t = useT();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  /**
   * WHY THIS EXISTS AT ALL.
   *
   * Passwords here are handed out by an admin and typed once every ninety
   * days, on a phone, often in a churchyard — and after a reset they are a
   * random string somebody is reading aloud (see CatechistsService: the
   * temporary password deliberately has no l/1 and no o/0 for the same
   * reason). Typing ten unfamiliar characters blind and being told only
   * "sai tài khoản hoặc mật khẩu" is how a person ends up locked out of a
   * password that was correct on the second attempt.
   *
   * Defaults to hidden, and RESETS to hidden on every submit failure below —
   * the state is not allowed to persist past the moment it was needed,
   * because the screen it is on gets handed to other people.
   */
  const [showPassword, setShowPassword] = useState(false);
  const [issues, setIssues] = useState<FieldIssue[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const fieldError = (name: string) =>
    issues.find((i) => i.field === name)?.message;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setMessage(null);

    // Validated with the SAME schema the backend uses. Catching it here saves
    // a round trip; the server still validates, because a client check is a
    // convenience and never a control.
    const parsed = loginSchema.safeParse({ username, password });
    if (!parsed.success) {
      setIssues(
        parsed.error.issues.map((i) => ({
          field: i.path.join('.'),
          message: i.message,
        })),
      );
      return;
    }
    setIssues([]);
    setBusy(true);

    try {
      const res = await api<LoginResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(parsed.data),
      });
      setAccessToken(res.accessToken);
      onSuccess(res.user);
    } catch (error) {
      /*
        Hidden again the moment the attempt fails. A wrong password leaves
        somebody staring at the screen, re-reading it, often holding the
        phone out to whoever gave them the password — and a field that is
        still showing it in plain text at that point is showing it to the
        room. They can tap the eye again; the app should not decide for them
        that it stays open.
      */
      setShowPassword(false);
      if (error instanceof ApiError) {
        setIssues(error.issues ?? []);
        setMessage(
          error.status === 429
            ? t('login.tooMany')
            : error.message,
        );
      } else {
        setMessage(t('common.noServer'));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page">
      <h1>{t('common.appName')}</h1>
      <p style={{ color: 'var(--fg-soft)' }}>{t('login.subtitle')} <a href="/ph">{t('login.parentPortal')}</a></p>

      <form onSubmit={submit} noValidate>
        <label style={ui.label} htmlFor="username">
          {t('login.username')}
        </label>
        <input
          id="username"
          style={ui.input}
          value={username}
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="username"
          onChange={(e) => setUsername(e.target.value)}
        />
        {fieldError('username') && <div style={ui.error}>{fieldError('username')}</div>}

        <label style={ui.label} htmlFor="password">
          {t('login.password')}
        </label>
        {/*
          The eye sits INSIDE the field's box rather than beside it. Beside
          it, the input shrinks to make room, and on a 375px phone a shorter
          password field next to a full-width username field reads as two
          different kinds of control. Relative wrapper, absolutely positioned
          button, and the input keeps padding on the right so a long password
          never runs under the glyph.
        */}
        <div style={{ position: 'relative' }}>
          <input
            id="password"
            type={showPassword ? 'text' : 'password'}
            style={{ ...ui.input, paddingRight: 48 }}
            value={password}
            autoComplete="current-password"
            onChange={(e) => setPassword(e.target.value)}
          />
          <button
            type="button"
            /* type="button" is load-bearing: the default inside a <form> is
               submit, so without it revealing the password would post it. */
            onClick={() => setShowPassword((v) => !v)}
            aria-label={
              showPassword ? t('login.hidePassword') : t('login.showPassword')
            }
            aria-pressed={showPassword}
            style={{
              position: 'absolute',
              top: 0,
              right: 0,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 44,
              height: '100%',
              minHeight: 44,
              padding: 0,
              color: 'var(--fg-muted)',
              background: 'transparent',
              border: 0,
              borderRadius: 8,
              cursor: 'pointer',
            }}
          >
            {showPassword ? <EyeOffIcon /> : <EyeIcon />}
          </button>
        </div>
        {fieldError('password') && <div style={ui.error}>{fieldError('password')}</div>}

        {message && <div style={{ ...ui.error, marginTop: 14 }}>{message}</div>}

        <button style={ui.button} type="submit" disabled={busy}>
          {busy ? t('login.submitting') : t('login.submit')}
        </button>
      </form>

      <div style={{ marginTop: 32 }}>
        <DisplaySettings compact />
      </div>
    </main>
  );
}
