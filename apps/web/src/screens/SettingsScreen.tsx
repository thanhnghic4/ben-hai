import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, getAccessToken } from "../lib/api";
import { DisplaySettings } from "../lib/DisplaySettings";
import { useI18n, useT, roleLabel, type MessageKey } from "../lib/i18n";
import {
  LogoutIcon,
  PulseIcon,
  SlidersIcon,
  UserIcon,
} from "../lib/icons";
import { HubGroup, HubRow, HubScreen } from "../lib/HubList";
import { useTheme, type ThemeChoice } from "../lib/theme";
import type { SettingsSection } from "../lib/nav";
import { ui } from "../lib/ui";
import type { SessionUser } from "./LoginScreen";

/**
 * ════════════════════════════════════════════════════════════════
 *  ONE PLACE FOR EVERY CHOICE THE APP OFFERS — NOW A LIST, NOT A PILE
 * ════════════════════════════════════════════════════════════════
 *
 * Before this screen there was no such place: the theme and language pair
 * sat in a card on the home screen, a second copy sat under the login form,
 * a third under the iOS install gate, and sign-out was a button at the
 * bottom of the home screen underneath a JSON dump. "Where do I change the
 * app to English" had a different answer depending on which screen you were
 * looking at.
 *
 * The first version of this screen answered that by stacking all four
 * answers down one page — the account, the appearance controls, a collapsed
 * diagnostics panel, sign-out — every one of them open at once and every one
 * the same visual weight. That works for four. It stopped working the moment
 * anything else moved in.
 *
 * So this is now a grouped LIST, the shape everybody already knows from the
 * Cài đặt app on their own phone. Each row says what it is and what it is
 * currently set to; the detail is one tap in, on a page of its own with a
 * back button to this list. Adding a fifth setting adds a row, not another
 * screenful.
 *
 * WHAT LEFT AGAIN. Niên khóa lived here for a while, and it was the wrong
 * home: it is not a preference, it is the first of the four registers an
 * academic board sets up in August. It is now a tab of Quản lý, next to the
 * lớp, huynh trưởng and thiếu nhi that all hang off it. This page is back to
 * being about THIS DEVICE and THIS ACCOUNT.
 *
 * WHAT STAYED PUT:
 *
 *   - The two copies of DisplaySettings elsewhere. The login screen and the
 *     install gate are both reachable BEFORE there is a session, and telling
 *     somebody who cannot read Vietnamese to sign in first and then find the
 *     settings page is the same as not telling them at all.
 *   - The temporary-password warning, on the list itself rather than inside
 *     the account page. It is not a status readout, it is a job the person
 *     has to do, and burying a job one tap deeper is how it never gets done.
 *   - Sign-out at the bottom, alone in its own group, with the sentence that
 *     answers the question everybody asks before pressing it.
 *
 * AND IT IS NO LONGER THE ONLY LIST LIKE THIS. Quản lý was a segmented
 * switch pinned across the top of four screens and is now the same grouped
 * list with the same rows and the same back button; the three pieces both
 * screens are built from live in lib/HubList.tsx, along with the argument
 * for moving Quản lý onto them.
 */
export function SettingsScreen({
  user,
  section,
  onSection,
  onLogout,
}: {
  user: SessionUser;
  /** Which sub-page is open; the list itself when undefined. */
  section?: SettingsSection;
  onSection: (section: SettingsSection | null) => void;
  onLogout: () => void;
}) {
  const t = useT();
  const { lang } = useI18n();
  const { choice } = useTheme();

  if (section === "display") {
    return (
      <SettingsSub
        title={t("settings.title")}
        hint={t("settings.displayHint")}
        onBack={() => onSection(null)}
      >
        {/*
          `compact` — the card's own "Hiển thị" heading would be the third
          time the word appears on a page whose title is already Hiển thị.
        */}
        <section style={ui.card}>
          <DisplaySettings compact />
        </section>
      </SettingsSub>
    );
  }

  if (section === "account") {
    return (
      <SettingsSub
        title={t("settings.account")}
        hint={t("settings.accountHint")}
        onBack={() => onSection(null)}
      >
        <section style={ui.card}>
          {/*
            A real <dl>. Two labelled values is exactly what the element is
            for, and a screen reader announces "Vai trò: Huynh trưởng"
            instead of two loose lines.
          */}
          <dl style={definitionList}>
            <dt style={term}>{t("settings.accountName")}</dt>
            <dd style={definition}>{user.username ?? t("app.savedSession")}</dd>
            <dt style={term}>{t("settings.accountRole")}</dt>
            <dd style={definition}>{roleLabel(t, user.role)}</dd>
          </dl>
        </section>
        {user.mustChangePassword && (
          <div style={{ ...ui.card, ...ui.confirmCard }}>
            {t("home.tempPassword")}
          </div>
        )}
      </SettingsSub>
    );
  }

  if (section === "diagnostics" && user.isAdmin) {
    return (
      <SettingsSub
        title={t("settings.diagnostics")}
        hint={t("settings.diagnosticsHint")}
        onBack={() => onSection(null)}
      >
        <Diagnostics />
      </SettingsSub>
    );
  }

  return (
    <HubScreen title={t("settings.pageTitle")}>
      {user.mustChangePassword && (
        <div style={{ ...ui.card, ...ui.confirmCard }}>
          {t("home.tempPassword")}
        </div>
      )}

      <HubGroup title={t("settings.groupGeneral")}>
        <HubRow
          icon={<UserIcon />}
          label={t("settings.account")}
          value={user.username ?? t("app.savedSession")}
          onClick={() => onSection("account")}
        />
        {/*
          The current setting, on the row. It is what makes the list worth
          reading without opening anything: somebody checking whether the app
          is following the phone's dark mode gets the answer here.
        */}
        <HubRow
          icon={<SlidersIcon />}
          label={t("settings.title")}
          value={`${t(THEME_LABELS[choice])} · ${lang === "vi" ? t("settings.lang.vi") : t("settings.lang.en")}`}
          onClick={() => onSection("display")}
        />
      </HubGroup>

      {/*
        ADMIN, not ADMIN/MANAGER, unlike most of what this app gates. Adding
        one make-up Sunday is housekeeping; redrawing the year moves the
        denominator of every attendance score in the parish. As always the
        check that matters is the server's — SessionsController refuses
        everybody else — and hiding the row only keeps the list from offering
        a 403.
      */}
      {user.isAdmin && (
        <HubGroup title={t("settings.groupSystem")}>
          <HubRow
            icon={<PulseIcon />}
            label={t("settings.diagnostics")}
            onClick={() => onSection("diagnostics")}
          />
        </HubGroup>
      )}

      {/*
        Alone in its own group, at the bottom, with the sentence underneath.
        Red on the label and not on the whole row: it ends a session, it does
        not throw away work, and the footer says so.
      */}
      <HubGroup footer={t("settings.logoutHint")}>
        <HubRow
          icon={<LogoutIcon />}
          label={t("settings.logout")}
          tint="var(--danger)"
          danger
          onClick={onLogout}
        />
      </HubGroup>
    </HubScreen>
  );
}

/**
 * A settings sub-page — the same page for all three, so they cannot drift.
 *
 * It is HubScreen with the back label filled in, which is the whole of what
 * a sub-page of a hub is; Quản lý's four screens do exactly the same thing
 * with `manage.backToList`. Kept as a named wrapper here rather than
 * repeated at three call sites, because the label is what makes back
 * trustworthy and it must say "Cài đặt" on all three.
 */
function SettingsSub({
  title,
  hint,
  onBack,
  children,
}: {
  title: string;
  hint: string;
  onBack: () => void;
  children: ReactNode;
}) {
  const t = useT();
  return (
    <HubScreen
      title={title}
      subtitle={hint}
      back={{ label: t("settings.backToList"), onClick: onBack }}
    >
      {children}
    </HubScreen>
  );
}

const THEME_LABELS: Record<ThemeChoice, MessageKey> = {
  system: "settings.theme.system",
  light: "settings.theme.light",
  dark: "settings.theme.dark",
};

interface HealthResponse {
  status: string;
  uptimeSeconds: number;
}
interface ReadyResponse {
  status: string;
  database: string;
  elapsedMs: number;
  error?: string;
  note?: string;
}

/**
 * The old home-screen panels — now a page of their own rather than a
 * collapsed section on the settings list.
 *
 * The polling only runs WHILE THIS PAGE IS OPEN, which is now simply while
 * this component is mounted: two requests every three seconds, forever, on a
 * phone that spends the morning on parish wifi, in aid of a panel read twice
 * a year, is a battery cost paid for nothing. Walking back to the list
 * unmounts it and the requests stop.
 */
function Diagnostics() {
  const t = useT();

  const health = useQuery({
    queryKey: ["health"],
    queryFn: () => api<HealthResponse>("/health"),
    refetchInterval: 3000,
    refetchIntervalInBackground: true,
    staleTime: 0,
    retry: false,
  });

  const ready = useQuery({
    queryKey: ["ready"],
    queryFn: () => api<ReadyResponse>("/ready"),
    refetchInterval: 3000,
    refetchIntervalInBackground: true,
    staleTime: 0,
    retry: false,
  });
  const me = useQuery({
    queryKey: ["me"],
    queryFn: () => api<Record<string, unknown>>("/auth/me"),
    staleTime: 0,
    retry: false,
  });

  const claims = decodePayload(getAccessToken());
  const hasClassClaim = claims !== null && "classGroupId" in claims;

  return (
    <div className="grid-2" style={{ marginTop: 16 }}>
      <section style={{ ...ui.card, marginTop: 0 }}>
        <b>{t("diag.systemStatus")}</b>
        <div style={{ marginTop: 8 }}>
          <div>
            {health.isSuccess ? "🟢" : "🔴"} <code>/api/health</code> —{" "}
            {t("diag.probeProcess")}
            {health.data ? ` (uptime ${health.data.uptimeSeconds}s)` : ""}
          </div>
          <div>
            {ready.data?.database === "up" ? "🟢" : "🔴"}{" "}
            <code>/api/ready</code> — {t("diag.probeDatabase")}
            {ready.data ? ` (${ready.data.elapsedMs}ms)` : ""}
          </div>
        </div>
        {ready.data?.error && (
          <div style={{ ...ui.error, fontFamily: "monospace", fontSize: 12 }}>
            {ready.data.error}
          </div>
        )}
        <p style={{ ...ui.subtle, marginBottom: 0 }}>{t("diag.probeHint")}</p>
      </section>

      <section style={{ ...ui.card, marginTop: 0 }}>
        <b>{t("diag.tokenClaims")}</b>
        <pre style={codeBlock}>{JSON.stringify(claims, null, 2)}</pre>
        <div style={{ color: hasClassClaim ? "var(--danger)" : "var(--ok)" }}>
          {hasClassClaim ? t("diag.claimBad") : t("diag.claimGood")}
        </div>
      </section>

      <section style={{ ...ui.card, marginTop: 0 }}>
        <b>GET /api/auth/me</b>
        <pre style={codeBlock}>
          {me.isError ? String(me.error) : JSON.stringify(me.data, null, 2)}
        </pre>
      </section>
    </div>
  );
}

/** Decodes the JWT payload for display. No verification — the server does that. */
function decodePayload(token: string | null): Record<string, unknown> | null {
  if (!token) return null;
  try {
    const part = token.split(".")[1];
    const padded = part.padEnd(
      part.length + ((4 - (part.length % 4)) % 4),
      "=",
    );
    return JSON.parse(atob(padded.replace(/-/g, "+").replace(/_/g, "/")));
  } catch {
    return null;
  }
}

const definitionList = {
  display: "grid",
  gridTemplateColumns: "auto 1fr",
  gap: "4px 12px",
  margin: 0,
} as const;

const term = { color: "var(--fg-muted)", fontSize: 14 } as const;
const definition = {
  margin: 0,
  fontWeight: 600,
  wordBreak: "break-word",
} as const;

const codeBlock = {
  fontSize: 12,
  overflowX: "auto",
  background: "var(--bg-sunken)",
  color: "var(--fg)",
  padding: 10,
  borderRadius: 6,
} as const;
