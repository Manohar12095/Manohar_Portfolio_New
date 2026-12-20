import { useCallback, useEffect, useState, useMemo } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  Activity, Award, Briefcase, CalendarDays, Cpu, Database, ExternalLink, FolderKanban, Image, LayoutList, Lock, Mail, Palette, Power, Route, RotateCcw, Save, Settings, Shield, Sparkles, Trophy, User, Users,
} from "lucide-react";
import { useContent } from "../context/ContentContext";
import { getIn } from "../lib/shape";
import { getAdapter } from "../data/store";
import { endSession, isSessionActive, touchSession } from "./auth";
import { ObjectsField, SchemaForm } from "./fields";
import { TABS } from "./schemas";
import Gate from "./Gate";
import ErrorBoundary from "../components/ErrorBoundary";
import SectionsEditor from "./SectionsEditor";
import ThemesTab from "./ThemeEditor";
import DataTools from "./DataTools";
import MediaTab from "./MediaLibrary";
import MonitoringTab from "./MonitoringTab";
import CertificatesTab from "./CertificatesTab";
import PersonalSpaceTab from "./PersonalSpaceTab";
import UsersTab from "./UsersTab";
import UserControlTab from "./UserControlTab";
import DailyLogsTab from "./DailyLogsTab";
import "./admin.css";

const ICONS = {
  settings: Settings, layout: LayoutList, sparkles: Sparkles, user: User, route: Route, briefcase: Briefcase, folder: FolderKanban,
  cpu: Cpu, trophy: Trophy, calendar: CalendarDays, mail: Mail, palette: Palette, database: Database, image: Image, activity: Activity,
  award: Award, lock: Lock, users: Users, shield: Shield,
};

/** One editable part of the content (an object's fields, or a list of cards). */
function Block({ block }) {
  const { content, updateAt } = useContent();
  const value = getIn(content, block.path);
  const onChange = (v) => updateAt(block.path, v);
  return (
    <section className="adm-block" aria-label={block.title}>
      <h3 className="adm-block-title">{block.title}</h3>
      {block.list ? <ObjectsField field={block.list} value={value} onChange={onChange} /> : <SchemaForm fields={block.fields} value={value} onChange={onChange} />}
    </section>
  );
}

function Status({ dirty, status }) {
  let cls = "is-idle";
  let text = "No unsaved changes";
  if (status.state === "saving") (cls = "is-busy"), (text = "Saving…");
  else if (status.state === "error") (cls = "is-error"), (text = status.msg);
  else if (dirty) (cls = "is-dirty"), (text = "Unsaved changes");
  else if (status.state === "saved") (cls = "is-saved"), (text = "All changes saved");
  return (
    <span className={`adm-status ${cls}`} role="status" aria-live="polite">
      <i aria-hidden="true" /> {text}
    </span>
  );
}

function Shell({ onLock }) {
  const { content, dirty, status, save, discard, saveSettingsImmediate } = useContent();
  const { hash: routerHash } = useLocation();
  const [windowHash, setWindowHash] = useState(() => (typeof window !== "undefined" ? window.location.hash : ""));
  const [epoch, setEpoch] = useState(0); // bumping this re-creates the editors after Discard
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [userRole, setUserRole] = useState("viewer"); // Default least-privilege until Supabase session resolves
  const [userEmail, setUserEmail] = useState("");
  const [roleChecked, setRoleChecked] = useState(false);
  const [savingCloseMode, setSavingCloseMode] = useState(false);
  const [closeModeFeedback, setCloseModeFeedback] = useState({ type: "", text: "" });

  useEffect(() => {
    setWindowHash(routerHash || "");
  }, [routerHash]);

  useEffect(() => {
    const onHashChange = () => setWindowHash(window.location.hash || "");
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const adapter = getAdapter();
  const supabase = adapter?.supabase;

  // Determine user role from Supabase session & admin_roles
  useEffect(() => {
    if (!supabase) {
      setRoleChecked(true);
      onLock();
      return;
    }
    let alive = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!alive) return;
      const email = data?.session?.user?.email?.toLowerCase();
      if (!email) {
        onLock();
        return;
      }
      setUserEmail(email);
      try {
        window.sessionStorage.setItem("portfolio.auth_email", email);
      } catch {
        /* ignore */
      }
      if (email === "manoharorignal@gmail.com" || email === "pvcmanohar@gmail.com") {
        setUserRole("superuser");
        try {
          window.sessionStorage.setItem("portfolio.super_user", "true");
          window.sessionStorage.setItem("portfolio.auth_role", "superuser");
        } catch {
          /* ignore */
        }
        setRoleChecked(true);
      } else {
        try {
          const { data: roleData } = await supabase
            .from("admin_roles")
            .select("role, is_blocked")
            .eq("email", email)
            .maybeSingle();
          if (!alive) return;
          if (!roleData || roleData.is_blocked) {
            onLock();
            return;
          }
          const resolvedRole = roleData.role || "viewer";
          setUserRole(resolvedRole);
          try {
            window.sessionStorage.setItem("portfolio.auth_role", resolvedRole);
            if (resolvedRole === "superuser") {
              window.sessionStorage.setItem("portfolio.super_user", "true");
            } else {
              window.sessionStorage.removeItem("portfolio.super_user");
            }
          } catch {
            /* ignore */
          }
        } catch {
          if (alive) setUserRole("viewer");
        } finally {
          if (alive) setRoleChecked(true);
        }
      }
    });
    return () => { alive = false; };
  }, [supabase, onLock]);

  const isSuperUser =
    roleChecked &&
    (userRole === "superuser" ||
      userEmail === "manoharorignal@gmail.com" ||
      userEmail === "pvcmanohar@gmail.com");

  // Filter tabs by role:
  // - Super User has access to every single tab.
  // - Editors and Viewers CANNOT view user login and activity data, and CANNOT access database or download backups.
  const accessibleTabs = useMemo(() => {
    return TABS.filter((t) => {
      if (isSuperUser) return true;
      if (
        t.id === "data" ||
        t.id === "users" ||
        t.id === "monitoring" ||
        t.id === "personal" ||
        t.id === "userControl"
      ) {
        return false;
      }
      return true;
    });
  }, [isSuperUser]);

  const activeHash = routerHash || windowHash;
  const tab = accessibleTabs.find((t) => `#${t.id}` === activeHash) || accessibleTabs[0] || TABS[0];
  const isViewer = userRole === "viewer";
  const siteClosed = Boolean(content?.settings?.siteClosed);

  const handleToggleCloseMode = useCallback(async () => {
    if (isViewer || savingCloseMode) return;
    const nextClosed = !siteClosed;
    setSavingCloseMode(true);
    setCloseModeFeedback({ type: "", text: "" });
    try {
      const ok = await saveSettingsImmediate({ siteClosed: nextClosed });
      if (ok === false) {
        setCloseModeFeedback({ type: "err", text: "Could not update website close mode." });
      } else {
        setCloseModeFeedback({
          type: "ok",
          text: nextClosed
            ? "Temporary Website Close Mode enabled (Site Closed)."
            : "Website restored to live public view (Site Live).",
        });
      }
    } catch (err) {
      setCloseModeFeedback({ type: "err", text: err?.message || "Failed to update close mode." });
    } finally {
      setSavingCloseMode(false);
    }
  }, [isViewer, savingCloseMode, siteClosed, saveSettingsImmediate]);

  // keep the page title and search engines out of the admin
  useEffect(() => {
    const prev = document.title;
    document.title = "Admin · Portfolio";
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex,nofollow";
    document.head.appendChild(meta);
    return () => {
      document.title = prev;
      meta.remove();
    };
  }, []);

  // leaving with unsaved work asks first
  useEffect(() => {
    if (!dirty) return;
    const h = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  // lock after 30 idle minutes
  useEffect(() => {
    const touch = () => touchSession();
    const events = ["pointerdown", "keydown"];
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    const timer = setInterval(() => {
      if (!isSessionActive()) onLock();
    }, 20000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, touch));
      clearInterval(timer);
    };
  }, [onLock]);

  // Ctrl/Cmd + S
  useEffect(() => {
    const h = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (userRole !== "viewer") save();
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [save, userRole]);

  // jump to the top when changing tab
  useEffect(() => {
    window.scrollTo(0, 0);
    setConfirmDiscard(false);
  }, [tab.id]);

  const doDiscard = async () => {
    await discard();
    setEpoch((n) => n + 1);
    setConfirmDiscard(false);
  };

  let body;
  if (tab.custom === "sections") body = <SectionsEditor />;
  else if (tab.custom === "dailylogs") body = <DailyLogsTab isViewer={isViewer} />;
  else if (tab.custom === "themes") body = <ThemesTab />;
  else if (tab.custom === "data") {
    body = isSuperUser ? (
      <DataTools isSuperUser={isSuperUser} />
    ) : (
      <div className="adm-access-restricted" style={{ padding: "40px", textAlign: "center" }}>
        <h3>Access Restricted: Super User Only</h3>
        <p>Database management, backups, and security settings are restricted to Super User.</p>
      </div>
    );
  }
  else if (tab.custom === "media") body = <MediaTab />;
  else if (tab.custom === "monitoring") {
    body = isSuperUser ? (
      <MonitoringTab />
    ) : (
      <div className="adm-access-restricted" style={{ padding: "40px", textAlign: "center" }}>
        <h3>Access Restricted: Super User Only</h3>
        <p>Activity monitoring and telemetry are restricted to Super User.</p>
      </div>
    );
  }
  else if (tab.custom === "certificates") body = <CertificatesTab />;
  else if (tab.custom === "personal") body = <PersonalSpaceTab currentUserEmail={userEmail} currentUserRole={userRole} />;
  else if (tab.custom === "users") {
    body = isSuperUser ? (
      <UsersTab currentUserEmail={userEmail} currentUserRole={userRole} />
    ) : (
      <div className="adm-access-restricted" style={{ padding: "40px", textAlign: "center" }}>
        <h3>Access Restricted: Super User Only</h3>
        <p>Visitor dossiers, IP details, and click streams are confidential to Super User.</p>
      </div>
    );
  }
  else if (tab.custom === "userControl") body = <UserControlTab currentUserEmail={userEmail} currentUserRole={userRole} />;
  else body = (
    <>
      {tab.id === "general" && (
        <section className={`adm-close-banner${siteClosed ? " is-closed" : ""}`} aria-label="Temporary Website Close Mode">
          <div className="adm-close-banner-info">
            <div className="adm-close-banner-head">
              <strong>Temporary Website Close Mode</strong>
              <span className={`adm-close-badge ${siteClosed ? "is-closed" : "is-live"}`}>
                <i className="adm-close-dot" aria-hidden="true" />
                {siteClosed ? "Site Closed" : "Site Live"}
              </span>
            </div>
            <p className="adm-help" style={{ marginTop: 0 }}>
              {siteClosed
                ? "Public visitors see “The website is under working” with 3D animations and the 5-ball hidden admin access."
                : "Public portfolio is live. Enable Close Mode immediately via AJAX without affecting unsaved draft fields."}
            </p>
            {closeModeFeedback.text && (
              <p
                className={closeModeFeedback.type === "err" ? "adm-err" : "adm-ok"}
                style={{ marginTop: 4 }}
                role="status"
              >
                {closeModeFeedback.text}
              </p>
            )}
          </div>
          <div className="adm-close-banner-actions">
            <button
              type="button"
              className={`adm-btn adm-btn-sm ${siteClosed ? "adm-btn-primary" : "adm-btn-danger"}`}
              disabled={isViewer || savingCloseMode}
              aria-pressed={siteClosed}
              onClick={handleToggleCloseMode}
            >
              <Power size={15} aria-hidden="true" />
              {savingCloseMode
                ? "Updating…"
                : siteClosed
                  ? "Reopen Website (Set Live)"
                  : "Close Website Temporarily"}
            </button>
          </div>
        </section>
      )}
      {tab.blocks.map((b) => <Block key={b.title} block={b} />)}
    </>
  );

  if (!roleChecked) {
    return <div className="adm-loading">Verifying permissions…</div>;
  }

  return (
    <div className="adm-shell">
      <a className="skip" href="#adm-main">
        Skip to editor
      </a>
      <header className="adm-top">
        <div className="adm-top-left">
          <strong className="adm-brand">Portfolio admin</strong>
          <span className={`adm-role-tag is-${userRole}`}>
            {userRole === "superuser" ? "Super User" : userRole === "editor" ? "Editor" : "Viewer (Read-Only)"}
          </span>
          <Status dirty={dirty} status={status} />
        </div>
        <div className="adm-top-actions">
          <button
            type="button"
            className={`adm-close-toggle ${siteClosed ? "is-closed" : "is-live"}`}
            disabled={isViewer || savingCloseMode}
            aria-pressed={siteClosed}
            onClick={handleToggleCloseMode}
            title={
              isViewer
                ? "Viewer mode - editing disabled"
                : "Toggle Temporary Website Close Mode immediately via AJAX"
            }
          >
            <span className="adm-close-dot" aria-hidden="true" />
            <Power size={14} aria-hidden="true" />
            <span>{savingCloseMode ? "Updating…" : siteClosed ? "Site Closed" : "Site Live"}</span>
          </button>
          <Link to="/" className="adm-btn adm-btn-sm">
            <ExternalLink size={15} /> View site
          </Link>
          {confirmDiscard ? (
            <>
              <button type="button" className="adm-btn adm-btn-sm adm-btn-danger" onClick={doDiscard}>
                Yes, discard
              </button>
              <button type="button" className="adm-btn adm-btn-sm" onClick={() => setConfirmDiscard(false)}>
                Keep editing
              </button>
            </>
          ) : (
            <button type="button" className="adm-btn adm-btn-sm" disabled={!dirty || isViewer} onClick={() => setConfirmDiscard(true)}>
              <RotateCcw size={15} /> Discard
            </button>
          )}
          <button
            type="button"
            className="adm-btn adm-btn-primary adm-btn-sm"
            disabled={!dirty || status.state === "saving" || isViewer}
            onClick={save}
            title={isViewer ? "Viewer mode - editing disabled" : "Ctrl + S"}
          >
            <Save size={15} /> Save
          </button>
          <button
            type="button"
            className="adm-btn adm-btn-sm adm-btn-lock"
            onClick={onLock}
            title="Sign out and lock admin panel"
            style={{ background: "rgba(239, 68, 68, 0.12)", color: "#ef4444", borderColor: "rgba(239, 68, 68, 0.3)" }}
          >
            <Lock size={14} /> Lock & Sign Out
          </button>
        </div>
      </header>

      {dirty && !isViewer && (
        <div className="adm-savebar" role="region" aria-label="Unsaved changes">
          <span>Unsaved changes</span>
          <button type="button" className="adm-btn adm-btn-primary adm-btn-sm" onClick={save} disabled={status.state === "saving"}>
            <Save size={15} /> Save
          </button>
        </div>
      )}

      <div className="adm-layout">
        <nav className="adm-nav" aria-label="Admin sections">
          {accessibleTabs.map((t) => {
            const Icon = ICONS[t.icon] || Settings;
            const on = t.id === tab.id;
            return (
              <Link key={t.id} to={`/admin#${t.id}`} className={on ? "is-on" : ""} aria-current={on ? "page" : undefined}>
                <Icon size={17} aria-hidden="true" /> <span>{t.label}</span>
              </Link>
            );
          })}
        </nav>

        <main id="adm-main" className="adm-main" tabIndex={-1}>
          <div className="adm-main-head">
            <h2>{tab.label}</h2>
            <p>{tab.blurb}</p>
          </div>
          <div key={`${tab.id}-${epoch}`} className="adm-tab">
            <ErrorBoundary key={tab.id} title={`Could not render "${tab.label}" tab`}>
              {body}
            </ErrorBoundary>
          </div>
        </main>
      </div>
    </div>
  );
}

export default function AdminApp() {
  const [unlocked, setUnlocked] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);

  // Verify that an actual active Supabase session exists before granting access
  useEffect(() => {
    if (!isSessionActive()) {
      setUnlocked(false);
      setCheckingAuth(false);
      return;
    }

    const adapter = getAdapter();
    const supa = adapter?.supabase;
    if (supa?.auth) {
      supa.auth.getSession().then(({ data }) => {
        if (data?.session?.user) {
          setUnlocked(true);
        } else {
          endSession();
          setUnlocked(false);
        }
        setCheckingAuth(false);
      }).catch(() => {
        endSession();
        setUnlocked(false);
        setCheckingAuth(false);
      });
    } else {
      setUnlocked(false);
      setCheckingAuth(false);
    }
  }, []);

  const lock = useCallback(async () => {
    endSession();
    try {
      window.sessionStorage.removeItem("portfolio.super_user");
      window.sessionStorage.removeItem("portfolio.auth_email");
      window.sessionStorage.removeItem("portfolio.auth_role");
      window.localStorage.removeItem("portfolio.super_user");
      const adapter = getAdapter();
      if (typeof adapter?.signOut === "function") {
        await adapter.signOut();
      }
      if (adapter?.supabase?.auth) {
        await adapter.supabase.auth.signOut();
      }
    } catch (e) {
      console.warn("Sign out error:", e);
    }
    setUnlocked(false);
  }, []);

  // the gate also keeps the tab title neutral and out of search results
  useEffect(() => {
    if (unlocked) return;
    const prev = document.title;
    document.title = "Admin sign in";
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex,nofollow";
    document.head.appendChild(meta);
    return () => {
      document.title = prev;
      meta.remove();
    };
  }, [unlocked]);

  if (checkingAuth) {
    return <div className="adm-loading">Verifying authentication…</div>;
  }

  return (
    <div className="adm" data-adm>
      {unlocked ? <Shell onLock={lock} /> : <Gate onUnlock={() => setUnlocked(true)} />}
    </div>
  );
}
