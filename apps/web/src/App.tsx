import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { DisplaySettings } from './lib/DisplaySettings';
import {
  isIOS,
  isInstalledPWA,
  requestPersistentStorage,
} from './db/offline-db';
import { setCacheOwner } from './db/offline-db';
import { api, refreshSession } from './lib/api';
import { useT } from './lib/i18n';
import { LoginScreen, type SessionUser } from './screens/LoginScreen';
import { HomeScreen } from './screens/HomeScreen';
import { ClassListScreen } from './screens/ClassListScreen';
import { AttendanceScreen } from './screens/AttendanceScreen';
import { AttendanceWeeksScreen } from './screens/AttendanceWeeksScreen';
import { AcademicYearsScreen } from './screens/AcademicYearsScreen';
import { ClassesManageScreen } from './screens/ClassesManageScreen';
import { ManageScreen } from './screens/ManageScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { StudentsScreen } from './screens/StudentsScreen';
import { StudentProfileScreen } from './screens/StudentProfileScreen';
import { CatechistsScreen } from './screens/CatechistsScreen';
import { CatechistProfileScreen } from './screens/CatechistProfileScreen';
import { AppNav } from './lib/AppNav';
import { NavProvider, type Route, type SettingsSection } from './lib/nav';
import { UserRole } from '@benhai/shared';

/**
 * Navigation is a handful of screens deep and never deep-linked, so it is
 * held in state rather than in the URL. react-router is a dependency but
 * adding it here would buy nothing: a PWA launched from the home screen
 * always starts at start_url, and a back button that navigates the browser
 * history is exactly what you do NOT want on a screen holding unsynced
 * edits.
 *
 * `Route` itself now lives in lib/nav.tsx, next to the context that carries
 * `go` down to the menu button on every screen. This file still owns the
 * state; it just no longer owns the only way to change it.
 */

export function App() {
  const t = useT();
  const queryClient = useQueryClient();
  const [needsInstall, setNeedsInstall] = useState(false);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [restoring, setRestoring] = useState(true);
  const [route, setRoute] = useState<Route>({ name: 'home' });

  useEffect(() => {
    // Block entry to the attendance screen when running inside a Safari tab.
    // See the full explanation in offline-db.ts.
    setNeedsInstall(isIOS() && !isInstalledPWA());
    void requestPersistentStorage();
  }, []);

  useEffect(() => {
    /**
     * On every launch, try to trade the refresh cookie for an access token.
     * The cookie is httpOnly, so this is the only way to find out whether a
     * session survives — and it must not be treated as an error when it does
     * not. A catechist who has not opened the app for two weeks still has a
     * valid 90-day cookie and should land straight on the home screen.
     */
    void (async () => {
      const ok = await refreshSession().catch(() => false);
      if (ok) {
        // `api` is already imported at the top of this file. The dynamic
        // import that used to be here bought nothing — Rollup cannot split a
        // module that is also statically imported, so it warned and then
        // inlined it anyway — and it made a plain call look like a
        // deliberate code-split.
        const me = await api<{ sub: string; personId: string; role: string }>(
          '/auth/me',
        ).catch(() => null);
        if (me) {
          setUser({
            id: me.sub,
            personId: me.personId,
            /*
             * null, not a translated string. The label for a restored
             * session has to change when the language does, and a string
             * frozen into state by an effect that runs once never would —
             * it would sit there in Vietnamese on an English screen.
             */
            username: null,
            role: me.role,
            mustChangePassword: false,
            isAdmin: me.role === UserRole.ADMIN,
          });
        }
      }
      setRestoring(false);
    })();
  }, []);

  /**
   * ════════════════════════════════════════════════════════════════
   *  WHEN THE ACCOUNT CHANGES, SO DOES EVERYTHING CACHED FOR IT
   * ════════════════════════════════════════════════════════════════
   *
   * One effect for all three ways `user` moves: signing in, a session
   * restored from the refresh cookie on launch, and signing out.
   *
   * THERE ARE TWO CACHES ON THIS DEVICE and both used to outlive the session
   * that filled them:
   *
   *  1. IndexedDB — the offline attendance layer. It is deliberately NOT
   *     cleared (unsent marks belong to the phone, not to the session), so
   *     instead it is scoped: every sheet records who downloaded it and
   *     `setCacheOwner` says who is asking. Signing out sets it to null and
   *     the whole cache reads as empty. Nothing is destroyed — a catechist's
   *     unsent marks are exactly where they left them at the next sign-in,
   *     and unreadable to anybody else in between. See version 4 in
   *     offline-db.ts.
   *
   *  2. React Query — the in-memory server cache. It has no such
   *     requirement and is simply thrown away. Otherwise the next person to
   *     sign in on a shared phone is served the previous one's class list,
   *     roster and open profiles from `['my-classes']`, `['students', …]`,
   *     `['student', personId]` — rendered without a single request, so not
   *     even a 403 stands in the way.
   *
   * The server was never fooled by either: every route re-derives the class
   * scope from the caller's own enrolment. Both were leaks at the display
   * layer, which for a register of children is quite bad enough.
   */
  useEffect(() => {
    queryClient.clear();
    void setCacheOwner(user?.id ?? null);
  }, [user?.id, queryClient]);

  if (needsInstall) {
    return (
      <main className="page">
        <h1>{t('install.title')}</h1>
        <p>{t('install.body')}</p>
        <ol>
          <li>{t('install.step1')}</li>
          <li>
            {t('install.step2')} <b>{t('install.step2b')}</b>
          </li>
          <li>{t('install.step3')}</li>
        </ol>
        {/*
          Offered HERE, on the one screen some people will ever see. It is
          also the screen most likely to be read by somebody who does not
          speak Vietnamese — a visitor helping set a phone up — and telling
          them how to install the app in a language they cannot read is the
          same as not telling them.
        */}
        <div style={{ marginTop: 24 }}>
          <DisplaySettings compact />
        </div>
      </main>
    );
  }

  if (restoring) {
    return <main className="page">{t('app.restoring')}</main>;
  }

  if (!user) return <LoginScreen onSuccess={setUser} />;

  /**
   * One logout, called from wherever the button happens to be.
   *
   * It does NOT clear IndexedDB. Unsent attendance belongs to the phone, not
   * to the session — a catechist who signs out on the way home and back in on
   * Sunday morning must find their marks exactly where they left them.
   */
  const logout = async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
    setRoute({ name: 'home' });
    setUser(null);
  };

  /**
   * WHAT THE MENU DRIVES.
   *
   * `go` is deliberately a plain setter and nothing more: no guard, no
   * "are you sure". The one place leaving does need a question — signing out
   * of a class with unsent marks — asks it on the attendance screen itself,
   * where the count that makes the question worth asking already lives.
   */
  const nav = {
    route,
    go: setRoute,
    logout: () => void logout(),
    // Only ever used to decide which rows the menu draws — never as a
    // permission. See the note on Nav.role.
    role: user.role,
  };

  const screen = () => {
    if (route.name === 'classes') {
      return (
        <ClassListScreen
          onOpenSheet={(sheetId) => setRoute({ name: 'attendance', sheetId })}
        />
      );
    }

    if (route.name === 'weeks') {
      return (
        <AttendanceWeeksScreen
          // `from` so the sheet's back button returns to the week that sent
          // them there rather than to this Sunday's class list.
          onOpenSheet={(sheetId) =>
            setRoute({ name: 'attendance', sheetId, from: 'weeks' })
          }
        />
      );
    }

    if (route.name === 'students') {
      return (
        <StudentsScreen
          scope={route.scope}
          onScope={(scope) => setRoute({ name: 'students', scope })}
          onOpenStudent={(personId) =>
            setRoute({ name: 'student', personId, back: route.scope })
          }
        />
      );
    }

    if (route.name === 'student') {
      return (
        <StudentProfileScreen
          personId={route.personId}
          onBack={() => setRoute({ name: 'students', scope: route.back })}
        />
      );
    }

    if (route.name === 'catechists') {
      return (
        <CatechistsScreen
          onOpenCatechist={(personId) =>
            setRoute({ name: 'catechist', personId })
          }
        />
      );
    }

    if (route.name === 'catechist') {
      /*
        Back always lands on the register, with no scope carried. Unlike the
        student roster — where back has to return to the class and page the
        user came from — this list is thirty rows with the filters at the
        top, so re-deriving it costs one request and remembers nothing worth
        remembering.
      */
      return (
        <CatechistProfileScreen
          personId={route.personId}
          onBack={() => setRoute({ name: 'catechists' })}
        />
      );
    }

    /*
      Quản lý's own page: the grouped list of the four registers, and nothing
      else. The rows lead to four separate routes — the student roster and
      the staff register above were already routes of their own long before
      the hub existed, and two of them have child screens whose back button
      has to land where it came from. See the note on the route in nav.tsx.
    */
    if (route.name === 'manage') {
      return <ManageScreen />;
    }

    if (route.name === 'manageClasses') {
      return <ClassesManageScreen />;
    }

    if (route.name === 'manageYears') {
      return <AcademicYearsScreen />;
    }

    if (route.name === 'attendance') {
      return (
        <AttendanceScreen
          sheetId={route.sheetId}
          backLabel={route.from === 'weeks' ? t('weeks.title') : undefined}
          onBack={() =>
            setRoute(
              route.from === 'weeks' ? { name: 'weeks' } : { name: 'classes' },
            )
          }
          onLogout={() => void logout()}
        />
      );
    }

    if (route.name === 'settings') {
      /*
        Every settings sub-page renders inside SettingsScreen's own chrome
        now, including Niên khóa and the year's Tuần nghỉ page nested inside
        it. The attendance calendar used to be the exception, rendered from
        here because it was a whole screen of its own — it is not a screen any
        more, it is part of the academic year, which is where the parish would
        look for it in the first place.
      */
      return (
        <SettingsScreen
          user={user}
          section={route.section}
          onSection={(section: SettingsSection | null) =>
            setRoute({ name: 'settings', section: section ?? undefined })
          }
          onLogout={() => void logout()}
        />
      );
    }

    return (
      <HomeScreen
        user={user}
        onTakeAttendance={() => setRoute({ name: 'classes' })}
        onOpenStudents={() =>
          setRoute({ name: 'students', scope: { kind: 'picker' } })
        }
        onOpenCatechists={() => setRoute({ name: 'catechists' })}
      />
    );
  };

  /*
    ════════════════════════════════════════════════════════════════
     THE SHELL — THE NAVIGATION, AND THE SCREEN BESIDE IT
    ════════════════════════════════════════════════════════════════

    Everything behind the sign-in is inside the provider, because everything
    behind the sign-in carries the navigation. The install gate and the login
    form are outside it on purpose: there is nowhere to go from either, and
    the `.shell` class is what reserves room for a bar those two screens do
    not have.

    `AppNav` is rendered FIRST and drawn either along the bottom of a phone
    or down the left of a screen; which one is index.css's decision, not
    this file's. It is deliberately outside `screen()` so it does not unmount
    and remount every time the route changes — a tab bar that redraws itself
    on every navigation flickers on exactly the phones this app is for.
  */
  return (
    <NavProvider value={nav}>
      <div className="shell">
        <AppNav />
        <div className="shell__main">{screen()}</div>
      </div>
    </NavProvider>
  );
}
