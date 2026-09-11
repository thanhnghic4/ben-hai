import type { ReactNode } from 'react';
import { UserRole } from '@benhai/shared';
import { AppHeader } from '../lib/AppHeader';
import { useT } from '../lib/i18n';
import { BadgeIcon, ChecklistIcon, ForwardArrow, PeopleIcon } from '../lib/icons';
import { ui } from '../lib/ui';
import type { SessionUser } from './LoginScreen';

/**
 * ════════════════════════════════════════════════════════════════
 *  THE HOME SCREEN — THE DOORS, AND NOTHING ELSE
 * ════════════════════════════════════════════════════════════════
 *
 * This screen used to carry the two probe lights, the decoded access token,
 * the raw JSON of /auth/me and the appearance controls, all under the two
 * buttons it exists for. Every one of those was written to be looked at
 * WHILE BUILDING the thing — and none of them means anything to a catechist
 * standing in a churchyard at ten to eight on a Sunday. A person who opens
 * the app to mark a class should not have to scroll past a JWT to find the
 * word "Điểm danh".
 *
 * So the diagnostics moved to the settings page, behind a collapsed section
 * (SettingsScreen), and the appearance controls moved there too — they are
 * settings, and settings now have exactly one place to live.
 *
 * What is left is the things the app is FOR, at full size, above the fold on
 * the smallest phone in the parish: điểm danh and the student roster for
 * everyone, plus the staff register for the two tiers that run it. Anything
 * that is none of those is one tap away in the menu at the top right, which
 * is on every screen.
 *
 * The third door is conditional and the first two are not, which is the rule
 * to hold on to if a fourth is ever proposed: a door earns its place here
 * only if the person looking at it can walk through it.
 *
 * The one thing that stayed: the temporary-password warning. It is not a
 * status readout, it is a job the person has to do, and burying a job in a
 * settings page is how it never gets done.
 */
export function HomeScreen({
  user,
  onTakeAttendance,
  onOpenStudents,
  onOpenCatechists,
}: {
  user: SessionUser;
  onTakeAttendance: () => void;
  onOpenStudents: () => void;
  onOpenCatechists: () => void;
}) {
  const t = useT();

  /**
   * THE THIRD DOOR IS NOT FOR EVERYONE, and that is the only reason this
   * screen knows a role at all.
   *
   * Two doors is the design (see the note above); a third one that most of
   * the parish taps into a 403 would undo it. So the staff register appears
   * for the two tiers that run it and for nobody else — the API is what
   * actually refuses the rest, as always.
   */
  const mayManageStaff =
    user.role === UserRole.ADMIN || user.role === UserRole.MANAGER;

  return (
    <main className="page">
      <AppHeader
        title={t('common.appName')}
        subtitle={
          <>
            {t('home.welcome')}{' '}
            <b style={{ color: 'var(--fg-soft)' }}>
              {user.username ?? t('app.savedSession')}
            </b>{' '}
            · {t('home.pickTask')}
          </>
        }
      />

      {user.mustChangePassword && (
        <div style={{ ...ui.card, ...ui.confirmCard }}>{t('home.tempPassword')}</div>
      )}

      {/*
        Side by side on a desktop, stacked on a phone, and NOTHING competes
        with them on either. Each carries a second line saying what is behind
        it — the words "Điểm danh" and "Danh sách học viên" are clear enough
        to a catechist who uses the app weekly and not at all clear to the
        one being shown it for the first time.
      */}
      <div className="grid-2" style={{ marginTop: 20 }}>
        <BigAction
          icon={<ChecklistIcon size={26} />}
          label={t('home.attendance')}
          hint={t('home.attendanceHint')}
          onClick={onTakeAttendance}
        />
        <BigAction
          icon={<PeopleIcon size={26} />}
          label={t('home.students')}
          hint={t('home.studentsHint')}
          tint="var(--teal)"
          onClick={onOpenStudents}
        />
        {mayManageStaff && (
          <BigAction
            icon={<BadgeIcon size={26} />}
            label={t('home.catechists')}
            hint={t('home.catechistsHint')}
            tint="var(--accent)"
            onClick={onOpenCatechists}
          />
        )}
      </div>
    </main>
  );
}

/**
 * A door, not a button.
 *
 * Tall enough to be hit without looking, and the icon is on the tinted disc
 * rather than the whole card being filled: two solid blocks of colour side
 * by side read as a warning about something, and there is nothing here to be
 * warned about.
 */
function BigAction({
  icon,
  label,
  hint,
  tint = 'var(--primary)',
  onClick,
}: {
  icon: ReactNode;
  label: string;
  hint: string;
  tint?: string;
  onClick: () => void;
}) {
  return (
    <button
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        width: '100%',
        boxSizing: 'border-box',
        minHeight: 88,
        padding: '16px 14px',
        textAlign: 'left',
        font: 'inherit',
        color: 'var(--fg)',
        background: 'var(--bg-raised)',
        border: '1px solid var(--border-strong)',
        borderRadius: 12,
        cursor: 'pointer',
      }}
      onClick={onClick}
    >
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          width: 48,
          height: 48,
          color: tint,
          background: 'var(--bg-sunken)',
          border: `1px solid ${tint}`,
          borderRadius: '50%',
        }}
      >
        {icon}
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 17, fontWeight: 700 }}>
          {label}
        </span>
        <span style={{ ...ui.subtle, display: 'block', marginTop: 2 }}>{hint}</span>
      </span>
      <span style={{ flexShrink: 0, color: 'var(--fg-muted)' }}>
        <ForwardArrow />
      </span>
    </button>
  );
}
