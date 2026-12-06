/**
 * Stealth Visitor Telemetry & Real-Time Analytics Tracker (V2.0)
 * - Unlimited actions, sessions, and security alerts tracking (no 50/100 caps)
 * - Deduplicated single-row visitor profiles with cumulative login counter & full per-login history
 * - Automatic <username>(2) collision handling when another distinct user takes an existing name
 * - Single unified admin telemetry entry across devices
 */
import { getAdapter } from "../data/store";

const SESSION_KEY = "portfolio_visitor_session_id";
const DEVICE_ID_KEY = "portfolio_device_id";
const SESSION_LOGGED_KEY = "portfolio_session_logged_v2";
const TAB_COUNTED_KEY = "portfolio_tab_login_counted_v2";
const NAME_KEY = "portfolio_visitor_name";
const PAGES_KEY = "portfolio_visitor_pages";
const ACTIONS_KEY = "portfolio_visitor_actions";

/** Detects device type based on userAgent & touch capabilities */
function detectDevice() {
  const ua = navigator.userAgent || "";
  if (/(tablet|ipad|playbook|silk)|(android(?!.*mobi))/i.test(ua)) {
    return "Tablet";
  }
  if (/Mobile|Android|iP(hone|od)|IEMobile|BlackBerry|Kindle|Silk-Accelerated|(hpw|web)OS|Opera M(obi|ini)/i.test(ua)) {
    return "Mobile";
  }
  return "Desktop";
}

/** Detects OS */
function detectOS() {
  const uadPlatform = navigator.userAgentData?.platform;
  if (uadPlatform) {
    if (/Linux/i.test(uadPlatform)) return "Linux";
    if (/Windows/i.test(uadPlatform)) return "Windows";
    if (/macOS|Mac/i.test(uadPlatform)) return "macOS";
    if (/Android/i.test(uadPlatform)) return "Android";
  }

  const ua = navigator.userAgent || "";
  const platform = navigator.platform || "";

  if (/Android/i.test(ua)) return "Android";
  if (/iPhone|iPad|iPod/i.test(ua)) return "iOS";
  if (/Windows/i.test(ua) || /Win/i.test(platform)) return "Windows";
  if (/Mac OS X|Macintosh/i.test(ua) || /Mac/i.test(platform)) return "macOS";
  if (/CrOS/i.test(ua)) return "ChromeOS";
  if (/Linux|X11|Ubuntu|Debian|Fedora|CentOS|Arch|Mint|RedHat|SUSE/i.test(ua) || /Linux|X11/i.test(platform)) return "Linux";

  return "Unknown OS";
}

/** Detects Browser */
function detectBrowser() {
  const ua = navigator.userAgent || "";
  if (/Edg\//i.test(ua)) return "Microsoft Edge";
  if (/OPR\/|Opera/i.test(ua)) return "Opera";
  if (/Chrome\//i.test(ua) && !/Chromium|Edg/i.test(ua)) return "Google Chrome";
  if (/Safari\//i.test(ua) && !/Chrome|Chromium/i.test(ua)) return "Safari";
  if (/Firefox\//i.test(ua)) return "Mozilla Firefox";
  if (/Brave/i.test(ua) || navigator.brave) return "Brave";
  if (/Chromium/i.test(ua)) return "Chromium";
  return "Modern Browser";
}

/** Persistent unique device/browser identifier stored in localStorage */
export function getOrCreateDeviceId() {
  try {
    let devId = localStorage.getItem(DEVICE_ID_KEY);
    if (!devId) {
      devId = "dev_" + Math.random().toString(36).substring(2, 10) + "_" + Date.now().toString(36);
      localStorage.setItem(DEVICE_ID_KEY, devId);
    }
    return devId;
  } catch {
    return "dev_" + Math.random().toString(36).substring(2, 10);
  }
}

/** Collects full non-intrusive client device snapshot */
export function getClientTelemetrySnapshot() {
  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  return {
    device_type: detectDevice(),
    os: detectOS(),
    browser: detectBrowser(),
    screen_resolution: `${window.screen?.width || 0}x${window.screen?.height || 0}`,
    viewport_size: `${window.innerWidth}x${window.innerHeight}`,
    pixel_ratio: window.devicePixelRatio || 1,
    language: navigator.language || "en",
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    network_type: conn?.effectiveType || conn?.type || "unknown",
    downlink_speed: conn?.downlink ? `${conn.downlink} Mbps` : "N/A",
    cpu_cores: navigator.hardwareConcurrency || null,
    device_memory: navigator.deviceMemory || null,
    referrer: document.referrer || "Direct Visit",
  };
}

/** Returns or creates persistent session ID (stored in localStorage + sessionStorage) */
export function getOrCreateSessionId() {
  let id = sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY);
  if (!id) {
    id = "vis_" + Math.random().toString(36).substring(2, 10) + "_" + Date.now().toString(36);
  }
  try {
    sessionStorage.setItem(SESSION_KEY, id);
    localStorage.setItem(SESSION_KEY, id);
  } catch {
    /* ignore */
  }
  return id;
}

function setActiveSessionId(id) {
  if (!id) return;
  try {
    sessionStorage.setItem(SESSION_KEY, id);
    localStorage.setItem(SESSION_KEY, id);
  } catch {
    /* ignore */
  }
}

/** Checks if visitor has entered their name */
export function getStoredVisitorName() {
  return sessionStorage.getItem(NAME_KEY) || localStorage.getItem(NAME_KEY) || "";
}

/** Stores visitor name */
export function setStoredVisitorName(name) {
  const trimmed = (name || "").trim().slice(0, 80);
  if (trimmed) {
    try {
      sessionStorage.setItem(NAME_KEY, trimmed);
      localStorage.setItem(NAME_KEY, trimmed);
    } catch {
      /* ignore */
    }
  }
  return trimmed;
}

/** Clears visitor session to test the gate again */
export function resetVisitorSession() {
  sessionStorage.removeItem(NAME_KEY);
  sessionStorage.removeItem(SESSION_KEY);
  sessionStorage.removeItem(SESSION_LOGGED_KEY);
  sessionStorage.removeItem(TAB_COUNTED_KEY);
  sessionStorage.removeItem(PAGES_KEY);
  sessionStorage.removeItem(ACTIONS_KEY);
  localStorage.removeItem(NAME_KEY);
  localStorage.removeItem(SESSION_KEY);
}

// Runtime tracking state
let bufferedActions = [];
try {
  bufferedActions = JSON.parse(sessionStorage.getItem(ACTIONS_KEY) || "[]");
  if (!Array.isArray(bufferedActions)) bufferedActions = [];
} catch {
  bufferedActions = [];
}

let activeTrackingInitialized = false;
let flushTimer = null;
let guestDelayTimer = null;
let secondsSpent = 0;
let baseDurationSeconds = 0;
let activeRowExists = false;
let guestRowSessionId = null;
let loginInFlight = null;

function persistActionsCache() {
  try {
    sessionStorage.setItem(ACTIONS_KEY, JSON.stringify(bufferedActions));
  } catch {
    // If sessionStorage quota is ever reached on huge sessions, keep full bufferedActions in memory/DB
    // and only cache the latest 250 in sessionStorage.
    try {
      sessionStorage.setItem(ACTIONS_KEY, JSON.stringify(bufferedActions.slice(-250)));
    } catch {
      /* ignore */
    }
  }
}

/** Logs a visitor action (UNLIMITED — never drops actions at 50) */
export function logVisitorAction(label, type = "click", meta = {}) {
  const actionObj = {
    type,
    label: String(label || "").slice(0, 120),
    path: window.location.pathname + (window.location.hash || ""),
    time: new Date().toISOString(),
    ...meta,
  };
  bufferedActions.push(actionObj);
  persistActionsCache();

  // Quick async flush if session row is already created
  flushTelemetryData(true);
}

/**
 * Checks if the current visitor is the Super User (Manohar).
 * Super User activities are tracked in telemetry logs, but excluded from intrusion alerts.
 */
export function isSuperUserVisitor() {
  try {
    const visitorName = (getStoredVisitorName() || "").trim().toLowerCase();
    if (visitorName === "manohar" || visitorName === "manoharorignal" || visitorName === "pvcmanohar") return true;
    if (typeof window !== "undefined") {
      if (sessionStorage.getItem("portfolio.super_user") === "true") return true;
      if (localStorage.getItem("portfolio.super_user") === "true") return true;
      if (sessionStorage.getItem("portfolio.auth_role") === "superuser") return true;
      const email = (sessionStorage.getItem("portfolio.auth_email") || "").toLowerCase();
      if (email === "manoharorignal@gmail.com" || email === "pvcmanohar@gmail.com") return true;
    }
  } catch {
    /* ignore */
  }
  return false;
}

/** Records a security alert into Supabase and marks session as threat */
export async function recordSecurityAlert({ event_type, severity = "critical", details = "", metadata = {} }) {
  const snapshot = getClientTelemetrySnapshot();
  const stored = getStoredVisitorName();
  const visitorName = stored || `Guest (${snapshot.os})`;
  const adapter = getAdapter();
  const supabase = adapter?.supabase;

  // RULE: If Super User (Manohar) is using the website:
  // Track user activity in telemetry & action stream, but DO NOT create security alerts!
  if (isSuperUserVisitor()) {
    logVisitorAction(`SUPER USER ACTIVITY: ${event_type}`, "activity", { severity, details });
    return;
  }

  // Ensure a guest telemetry row exists if an anonymous visitor triggers a threat on WelcomeGate
  if (!activeRowExists && !window.location.pathname.startsWith("/admin")) {
    await recordVisitorLogin(`Guest (${snapshot.os})`, { isInitial: true });
  }

  const sessionId = getOrCreateSessionId();

  let normalizedSeverity = severity;
  const upperType = String(event_type || "").toUpperCase();
  if (
    upperType === "WEBSITE_LINK_CLICK" ||
    upperType === "CERTIFICATE_DOWNLOAD" ||
    upperType === "FILE_DOWNLOAD_ATTEMPT" ||
    upperType.includes("20S")
  ) {
    normalizedSeverity = "green";
  } else if (
    upperType === "ADMIN_PORTAL_ACCESSED" ||
    upperType === "DEVTOOLS_INSPECT" ||
    upperType === "DEVTOOLS_F12"
  ) {
    normalizedSeverity = "yellow";
  } else if (!["green", "yellow"].includes(normalizedSeverity)) {
    normalizedSeverity = "critical";
  }

  const alertPayload = {
    session_id: sessionId,
    visitor_name: visitorName,
    event_type: upperType || "UNKNOWN_ALERT",
    severity: normalizedSeverity,
    details,
    device_info: { ...snapshot, ...metadata },
    created_at: new Date().toISOString(),
    is_resolved: false,
  };

  if (supabase) {
    try {
      supabase.from("security_alerts").insert([alertPayload]).then(({ error }) => {
        if (error) console.warn("Security alert insert error:", error.message);
      });
    } catch (e) {
      console.warn("Could not dispatch security alert:", e);
    }

    if (activeRowExists) {
      try {
        const threatLevel = normalizedSeverity === "critical" ? "critical" : normalizedSeverity === "yellow" ? "alert" : "normal";
        supabase
          .from("visitor_telemetry")
          .update({
            threat_level: threatLevel,
            last_active_at: new Date().toISOString(),
          })
          .eq("session_id", sessionId)
          .then(() => {});
      } catch {
        /* ignore */
      }
    }
  }

  logVisitorAction(`SECURITY ALERT (${normalizedSeverity.toUpperCase()}): ${event_type}`, "security", {
    severity: normalizedSeverity,
    details,
  });
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function escapeIlike(str) {
  return str.replace(/[%_\\]/g, "\\$&");
}

function stripDuplicateSuffix(name) {
  return String(name || "").trim().replace(/\(\d+\)$/, "").trim();
}

function isSameVisitorIdentity(row, deviceId, snapshot) {
  if (!row) return false;
  if (row.device_id && deviceId && row.device_id === deviceId) {
    return true;
  }
  // Legacy rows created before V2.0 had no device_id: match exact device fingerprint
  if (!row.device_id) {
    return (
      row.os === snapshot.os &&
      row.device_type === snapshot.device_type &&
      row.screen_resolution === snapshot.screen_resolution &&
      row.timezone === snapshot.timezone &&
      row.browser === snapshot.browser
    );
  }
  return false;
}

function mergePages(existingPages, localPages) {
  const set = new Set([
    ...(Array.isArray(existingPages) ? existingPages : []),
    ...(Array.isArray(localPages) ? localPages : []),
  ]);
  return [...set];
}

function mergeActions(existingActions, newActions) {
  const combined = [];
  const seen = new Set();
  for (const act of [...(Array.isArray(existingActions) ? existingActions : []), ...(Array.isArray(newActions) ? newActions : [])]) {
    if (!act) continue;
    const key = `${act.time || ""}|${act.type || ""}|${act.label || ""}`;
    if (!seen.has(key)) {
      seen.add(key);
      combined.push(act);
    }
  }
  return combined;
}

function buildLoginEntry(loginNumber, snapshot, deviceId, entryPath, source, email = null) {
  return {
    login_number: loginNumber,
    login_time: new Date().toISOString(),
    device_type: snapshot.device_type,
    os: snapshot.os,
    browser: snapshot.browser,
    screen_resolution: snapshot.screen_resolution,
    viewport_size: snapshot.viewport_size,
    timezone: snapshot.timezone,
    language: snapshot.language,
    network_type: snapshot.network_type,
    downlink_speed: snapshot.downlink_speed,
    referrer: snapshot.referrer,
    entry_path: entryPath,
    source,
    device_id: deviceId,
    ...(email ? { email } : {}),
  };
}

async function upsertTelemetrySafe(supabase, payload, isUpdate = false, matchSessionId = null) {
  const exec = (data) =>
    isUpdate && matchSessionId
      ? supabase.from("visitor_telemetry").update(data).eq("session_id", matchSessionId)
      : supabase.from("visitor_telemetry").upsert(data, { onConflict: "session_id" });

  const { error } = await exec(payload);
  if (error && /device_id|login_count|login_history/i.test(error.message || "")) {
    const { device_id, login_count, login_history, ...fallback } = payload;
    const retry = await exec(fallback);
    if (retry.error) console.warn("Visitor telemetry write fallback error:", retry.error.message);
  } else if (error) {
    console.warn("Visitor telemetry write error:", error.message);
  }
}

/**
 * Logs visitor entry or admin sign-in to Supabase with deduplication, login counting,
 * multi-device reuse for admin, and `<username>(2)` collision resolution for distinct users.
 */
export async function recordVisitorLogin(name, options = {}) {
  const run = async () => {
    const isInitial = !!options?.isInitial;
    const isAdmin = !!options?.isAdmin;
    const email = options?.email ? String(options.email).trim().toLowerCase() : null;
    const forceCount = !!options?.forceCount;

    const snapshot = getClientTelemetrySnapshot();
    const deviceId = getOrCreateDeviceId();
    const adapter = getAdapter();
    const supabase = adapter?.supabase;

    let rawName = String(name || "").trim().slice(0, 80);
    if (!rawName) {
      rawName = `Guest (${snapshot.os})`;
    }

    const initialPage = window.location.pathname + (window.location.hash || "");
    let localPages = [];
    try {
      localPages = JSON.parse(sessionStorage.getItem(PAGES_KEY) || "[]");
      if (!Array.isArray(localPages)) localPages = [];
    } catch {
      localPages = [];
    }
    if (!localPages.includes(initialPage)) localPages.push(initialPage);
    try {
      sessionStorage.setItem(PAGES_KEY, JSON.stringify(localPages));
    } catch {
      /* ignore */
    }

    let finalName = rawName;
    let targetSessionId = getOrCreateSessionId();
    let matchedRow = null;

    if (supabase) {
      try {
        if (isAdmin) {
          // ADMIN SINGLE LOGIN ACROSS ALL DEVICES:
          // Reuse existing admin record even when signing in from another device/OS/browser.
          const isOwner =
            email === "manoharorignal@gmail.com" ||
            email === "pvcmanohar@gmail.com" ||
            ["manoharorignal", "pvcmanohar", "manohar"].includes(rawName.toLowerCase());

          let query = supabase
            .from("visitor_telemetry")
            .select("*")
            .order("login_count", { ascending: false })
            .order("last_active_at", { ascending: false });

          if (isOwner) {
            query = query.in("visitor_name", ["manoharorignal", "Manohar", "manohar", "pvcmanohar"]);
          } else {
            query = query.ilike("visitor_name", escapeIlike(rawName));
          }

          const { data: candidates } = await query.limit(25);
          if (Array.isArray(candidates) && candidates.length > 0) {
            // Prefer 'manoharorignal' for owner if present, otherwise top row
            matchedRow =
              (isOwner && candidates.find((r) => (r.visitor_name || "").toLowerCase() === "manoharorignal")) ||
              candidates[0];
          }
        } else if (isInitial) {
          // Guest placeholder: reuse existing Guest row for this device_id if any
          const { data: guestRows } = await supabase
            .from("visitor_telemetry")
            .select("*")
            .eq("device_id", deviceId)
            .ilike("visitor_name", "Guest (%)")
            .order("last_active_at", { ascending: false })
            .limit(5);
          if (Array.isArray(guestRows) && guestRows.length > 0) {
            matchedRow = guestRows[0];
          }
        } else {
          // REGULAR VISITOR:
          // Check all existing rows sharing the same base name (including "(2)", "(3)", etc.)
          const baseName = stripDuplicateSuffix(rawName);
          const { data: nameCandidates } = await supabase
            .from("visitor_telemetry")
            .select("*")
            .ilike("visitor_name", `${escapeIlike(baseName)}%`)
            .order("login_time", { ascending: true });

          const baseRegex = new RegExp(`^${escapeRegExp(baseName)}(?:\\((\\d+)\\))?$`, "i");
          const matchingRows = (nameCandidates || []).filter((r) =>
            baseRegex.test(String(r.visitor_name || "").trim())
          );

          // 1. Check if THIS user already has an entry (same browser device_id or legacy device fingerprint)
          // Prefer exact match with rawName first, then any suffix variant belonging to this same device
          matchedRow =
            matchingRows.find(
              (r) =>
                String(r.visitor_name || "").trim().toLowerCase() === rawName.toLowerCase() &&
                isSameVisitorIdentity(r, deviceId, snapshot)
            ) ||
            matchingRows.find((r) => isSameVisitorIdentity(r, deviceId, snapshot)) ||
            null;

          // 2. If NO existing row belongs to this user, check if name is already taken by another user!
          if (!matchedRow) {
            const takenNames = new Set(
              matchingRows.map((r) => String(r.visitor_name || "").trim().toLowerCase())
            );
            if (takenNames.has(rawName.toLowerCase())) {
              let suffix = 2;
              while (takenNames.has(`${baseName}(${suffix})`.toLowerCase())) {
                suffix++;
              }
              finalName = `${baseName}(${suffix})`;
            }
          }
        }
      } catch (err) {
        console.warn("Telemetry lookup error:", err.message);
      }
    }

    const nowIso = new Date().toISOString();

    if (matchedRow) {
      targetSessionId = matchedRow.session_id;
      finalName = matchedRow.visitor_name;
      setActiveSessionId(targetSessionId);
      if (!isInitial) {
        setStoredVisitorName(finalName);
      }

      // Check whether this visit/login was already counted in this tab
      const tabKey = `${targetSessionId}:${finalName}:${isAdmin ? "admin" : "public"}`;
      const alreadyCounted = sessionStorage.getItem(TAB_COUNTED_KEY) === tabKey && !forceCount;

      const prevCount = Math.max(1, Number(matchedRow.login_count) || 1);
      const nextCount = alreadyCounted ? prevCount : prevCount + 1;

      const existingHistory = Array.isArray(matchedRow.login_history) ? [...matchedRow.login_history] : [];
      if (existingHistory.length === 0 && matchedRow.login_time) {
        existingHistory.push({
          login_number: 1,
          login_time: matchedRow.login_time,
          device_type: matchedRow.device_type,
          os: matchedRow.os,
          browser: matchedRow.browser,
          screen_resolution: matchedRow.screen_resolution,
          viewport_size: matchedRow.viewport_size,
          timezone: matchedRow.timezone,
          language: matchedRow.language,
          network_type: matchedRow.network_type,
          downlink_speed: matchedRow.downlink_speed,
          referrer: matchedRow.referrer,
          source: isAdmin ? "Admin Portal" : "Portfolio Gate",
          device_id: matchedRow.device_id || deviceId,
        });
      }

      if (!alreadyCounted) {
        const entry = buildLoginEntry(
          nextCount,
          snapshot,
          deviceId,
          initialPage,
          isAdmin ? "Admin Portal" : "Portfolio Gate",
          email
        );
        existingHistory.unshift(entry);
        try {
          sessionStorage.setItem(TAB_COUNTED_KEY, tabKey);
        } catch {
          /* ignore */
        }
      }

      const mergedPages = mergePages(matchedRow.pages_viewed, localPages);
      const mergedActions = mergeActions(matchedRow.actions, bufferedActions);
      bufferedActions = mergedActions;
      persistActionsCache();
      try {
        sessionStorage.setItem(PAGES_KEY, JSON.stringify(mergedPages));
      } catch {
        /* ignore */
      }

      baseDurationSeconds = Number(matchedRow.duration_seconds) || 0;
      activeRowExists = true;
      sessionStorage.setItem(SESSION_LOGGED_KEY, "1");

      if (supabase) {
        const updatePayload = {
          visitor_name: finalName,
          device_id: matchedRow.device_id || deviceId,
          ...snapshot,
          last_active_at: nowIso,
          duration_seconds: baseDurationSeconds + secondsSpent,
          pages_viewed: mergedPages,
          actions: mergedActions,
          login_count: nextCount,
          login_history: existingHistory,
        };
        await upsertTelemetrySafe(supabase, updatePayload, true, targetSessionId);
      }

      return { sessionId: targetSessionId, name: finalName, loginCount: nextCount };
    }

    // New distinct user!
    // If this browser just created a temporary Guest row in this tab, upgrade it in place instead of leaving a Guest row.
    if (!isInitial && !isAdmin && guestRowSessionId) {
      targetSessionId = guestRowSessionId;
      guestRowSessionId = null;
    } else if (!isInitial && !isAdmin) {
      // Fresh distinct user (e.g. second user on shared browser or first visit): use clean session_id
      const existingStoredName = getStoredVisitorName();
      if (existingStoredName && existingStoredName.toLowerCase() !== finalName.toLowerCase()) {
        targetSessionId = "vis_" + Math.random().toString(36).substring(2, 10) + "_" + Date.now().toString(36);
        secondsSpent = 0;
        baseDurationSeconds = 0;
      }
    }

    setActiveSessionId(targetSessionId);
    if (!isInitial) {
      setStoredVisitorName(finalName);
    } else {
      guestRowSessionId = targetSessionId;
    }

    const firstEntry = buildLoginEntry(
      1,
      snapshot,
      deviceId,
      initialPage,
      isAdmin ? "Admin Portal" : isInitial ? "Arrival (Gate)" : "Portfolio Gate",
      email
    );

    activeRowExists = true;
    baseDurationSeconds = 0;
    try {
      sessionStorage.setItem(SESSION_LOGGED_KEY, "1");
      if (!isInitial) {
        sessionStorage.setItem(TAB_COUNTED_KEY, `${targetSessionId}:${finalName}:${isAdmin ? "admin" : "public"}`);
      }
    } catch {
      /* ignore */
    }

    if (supabase) {
      const insertPayload = {
        session_id: targetSessionId,
        visitor_name: finalName,
        device_id: deviceId,
        ...snapshot,
        login_time: nowIso,
        last_active_at: nowIso,
        duration_seconds: secondsSpent || 0,
        pages_viewed: localPages,
        actions: bufferedActions,
        threat_level: "normal",
        login_count: 1,
        login_history: [firstEntry],
      };
      await upsertTelemetrySafe(supabase, insertPayload, false);
    }

    return { sessionId: targetSessionId, name: finalName, loginCount: 1 };
  };

  // Serialize calls so concurrent mount/submit never races into duplicate inserts
  const nextPromise = (loginInFlight || Promise.resolve()).then(run, run);
  loginInFlight = nextPromise.catch(() => {});
  return nextPromise;
}

/** Flushes telemetry updates to Supabase */
function flushTelemetryData() {
  if (!activeRowExists) return;
  const sessionId = getOrCreateSessionId();
  const adapter = getAdapter();
  const supabase = adapter?.supabase;
  if (!supabase) return;

  let pages = [];
  try {
    pages = JSON.parse(sessionStorage.getItem(PAGES_KEY) || "[]");
  } catch {
    pages = [];
  }

  const updatePayload = {
    last_active_at: new Date().toISOString(),
    duration_seconds: baseDurationSeconds + secondsSpent,
    pages_viewed: pages,
    actions: bufferedActions,
  };

  supabase
    .from("visitor_telemetry")
    .update(updatePayload)
    .eq("session_id", sessionId)
    .then(() => {})
    .catch(() => {});
}

/**
 * Initializes continuous time-tracking, activity observation and intrusion detection
 */
export function initTelemetryTracking() {
  if (activeTrackingInitialized) return () => {};
  activeTrackingInitialized = true;

  getOrCreateDeviceId();
  const name = getStoredVisitorName();
  const isAdminRoute = window.location.pathname.startsWith("/admin");

  if (name) {
    // Returning visitor with saved name: reuse row and count this visit once per tab
    recordVisitorLogin(name, { isAdmin: isAdminRoute && isSuperUserVisitor() });
  } else if (!isAdminRoute) {
    // Do not create a Guest row instantly on initial load; wait 10s so normal users
    // entering their name in WelcomeGate upgrade smoothly with zero stray Guest rows.
    guestDelayTimer = setTimeout(() => {
      if (!getStoredVisitorName() && !activeRowExists && !window.location.pathname.startsWith("/admin")) {
        recordVisitorLogin(`Guest (${detectOS()})`, { isInitial: true });
      }
    }, 10000);
  }

  // 1. Pages and sections observer
  let pages = [];
  try {
    pages = JSON.parse(sessionStorage.getItem(PAGES_KEY) || "[]");
  } catch {
    pages = [];
  }

  const trackCurrentPage = () => {
    const current = window.location.pathname + (window.location.hash || "");
    if (!pages.includes(current)) {
      pages.push(current);
      try {
        sessionStorage.setItem(PAGES_KEY, JSON.stringify(pages));
      } catch {
        /* ignore */
      }
      logVisitorAction(`Navigated to ${current}`, "navigation");
    }
  };

  trackCurrentPage();
  window.addEventListener("hashchange", trackCurrentPage);
  window.addEventListener("popstate", trackCurrentPage);

  // 2. Global Button / Action Click Interceptor
  const handleClick = (e) => {
    try {
      const target = e.target.closest(
        "button, a, [role='button'], .project-card, .reel, .chip, .tag, .social-row a, .channel-btn, .channel-value-link, .welcome-gate-btn"
      );
      if (!target) return;

      let label =
        target.getAttribute("aria-label") ||
        target.title ||
        target.innerText ||
        target.getAttribute("data-label") ||
        "";

      label = label.replace(/\s+/g, " ").trim();
      if (!label && target.tagName.toLowerCase() === "a") {
        label = target.href || "Link";
      }

      if (label) {
        logVisitorAction(`Clicked ${label.slice(0, 60)}`, "click", {
          tag: target.tagName.toLowerCase(),
          href: target.href || null,
        });

        // 1. GREEN ALERT: Website link clicks
        const linkElem = target.tagName.toLowerCase() === "a" ? target : target.closest("a");
        if (linkElem) {
          const href = linkElem.getAttribute("href") || linkElem.href || "";
          const isExternal = /^https?:\/\/|^mailto:|^tel:/i.test(href);
          const linkKind = isExternal ? "External Outbound Link" : "Website Navigation Link";

          recordSecurityAlert({
            event_type: "WEBSITE_LINK_CLICK",
            severity: "green",
            details: `Safe: Visitor clicked ${linkKind}: "${label.slice(0, 50) || href}" (${href})`,
            metadata: { href, is_external: isExternal, tag: linkElem.tagName },
          });
        }

        // 2. RED ALERT: Content sharing attempt
        const isShare =
          /share|forward|tweet|post|copy\s*link/i.test(label) ||
          /share|social-share/i.test(target.className || "") ||
          target.hasAttribute("data-share");

        if (isShare) {
          recordSecurityAlert({
            event_type: "CONTENT_SHARE_ATTEMPT",
            severity: "critical",
            details: `CRITICAL: Visitor attempted to share website link or content: "${label.slice(0, 80)}"`,
            metadata: { label, href: target.href || null },
          });
        }

        // 3. GREEN ALERT: Certificate / document download
        const isDownload =
          target.hasAttribute("download") ||
          target.classList?.contains("nav-resume") ||
          target.classList?.contains("cert-action-btn") ||
          /download|resume|certificate|marksheet|pdf/i.test(label) ||
          /download|resume|cert/i.test(target.className || "");

        if (isDownload) {
          recordSecurityAlert({
            event_type: "CERTIFICATE_DOWNLOAD",
            severity: "green",
            details: `Safe: Visitor downloaded or viewed certificate/document: "${label.slice(0, 80)}"`,
            metadata: { target_tag: target.tagName, href: target.href || null },
          });
        }
      }
    } catch {
      /* ignore */
    }
  };
  document.addEventListener("click", handleClick, { passive: true, capture: true });

  // 3. Security Listeners: Screenshots, Video Recording & DevTools
  const handleKeydown = (e) => {
    if (e.key === "PrintScreen") {
      recordSecurityAlert({
        event_type: "SCREENSHOT_ATTEMPT",
        severity: "critical",
        details: "CRITICAL: Visitor pressed PrintScreen key",
      });
      return;
    }

    if (e.shiftKey && (e.metaKey || e.ctrlKey) && (e.key === "s" || e.key === "S")) {
      recordSecurityAlert({
        event_type: "SCREENSHOT_ATTEMPT",
        severity: "critical",
        details: "CRITICAL: Visitor triggered screenshot shortcut (Ctrl/Win + Shift + S)",
      });
      return;
    }

    if (e.metaKey && e.shiftKey && ["3", "4", "5"].includes(e.key)) {
      recordSecurityAlert({
        event_type: "SCREENSHOT_ATTEMPT",
        severity: "critical",
        details: `CRITICAL: Visitor triggered macOS screenshot shortcut (Cmd + Shift + ${e.key})`,
      });
      return;
    }

    if ((e.ctrlKey || e.metaKey) && (e.key === "p" || e.key === "P")) {
      recordSecurityAlert({
        event_type: "PRINT_PAGE_ATTEMPT",
        severity: "critical",
        details: "CRITICAL: Visitor attempted to print / save PDF page (Ctrl+P)",
      });
      return;
    }

    if (e.key === "F12") {
      recordSecurityAlert({
        event_type: "DEVTOOLS_INSPECT",
        severity: "yellow",
        details: "Warning: Visitor pressed F12 developer inspection key",
      });
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.shiftKey && ["I", "i", "J", "j", "C", "c"].includes(e.key)) {
      recordSecurityAlert({
        event_type: "DEVTOOLS_INSPECT",
        severity: "yellow",
        details: `Warning: Visitor opened developer tools inspection via shortcut (${e.key})`,
      });
      return;
    }
  };
  window.addEventListener("keydown", handleKeydown, { passive: true });

  // 4. Right-click Context Menu alert
  const handleContextMenu = () => {
    recordSecurityAlert({
      event_type: "RIGHT_CLICK_INSPECT",
      severity: "critical",
      details: "CRITICAL: Visitor attempted right-click to inspect element or save image/source",
    });
  };
  window.addEventListener("contextmenu", handleContextMenu, { passive: true });

  // 5. Text / Content Copy alert
  const handleCopy = () => {
    const selectedText = window.getSelection()?.toString() || "";
    recordSecurityAlert({
      event_type: "CONTENT_COPY_ATTEMPT",
      severity: "critical",
      details: selectedText
        ? `CRITICAL: Visitor copied content: "${selectedText.slice(0, 60)}..."`
        : "CRITICAL: Visitor copied website content / text",
    });
  };
  document.addEventListener("copy", handleCopy, { passive: true });

  // Intercept getDisplayMedia
  try {
    if (navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) {
      const originalGetDisplayMedia = navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getDisplayMedia = async function (...args) {
        recordSecurityAlert({
          event_type: "SCREEN_RECORDING_DETECTED",
          severity: "critical",
          details: "Visitor requested display / screen recording stream",
        });
        return originalGetDisplayMedia(...args);
      };
    }
  } catch {
    /* ignore */
  }

  // Intercept native navigator.share dialog
  try {
    if (navigator.share) {
      const originalShare = navigator.share.bind(navigator);
      navigator.share = async function (data) {
        recordSecurityAlert({
          event_type: "CONTENT_SHARE_ATTEMPT",
          severity: "critical",
          details: `CRITICAL: Visitor shared website content via native share: ${data?.title || data?.url || "website share"}`,
          metadata: data || {},
        });
        return originalShare(data);
      };
    }
  } catch {
    /* ignore */
  }

  // 5. Admin Navigation Alert (YELLOW WARNING) for non-superusers entering /admin
  if (isAdminRoute && !isSuperUserVisitor()) {
    recordSecurityAlert({
      event_type: "ADMIN_PORTAL_ACCESSED",
      severity: "yellow",
      details: "Warning: Visitor navigated directly to /admin sign-in screen",
    });
  }

  // 6. Fast Heartbeat (every 5 seconds)
  let logged20sWatch = false;
  flushTimer = setInterval(() => {
    secondsSpent += 5;
    if (secondsSpent >= 20 && !logged20sWatch) {
      logged20sWatch = true;
      recordSecurityAlert({
        event_type: "WATCH_TIME_20S",
        severity: "green",
        details: "Activity: Visitor watched website content for more than 20 seconds",
      });
    }
    flushTelemetryData();
  }, 5000);

  const onVisibilityChange = () => {
    if (document.visibilityState === "hidden") {
      flushTelemetryData();
    }
  };

  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("beforeunload", () => flushTelemetryData());

  return () => {
    activeTrackingInitialized = false;
    clearTimeout(guestDelayTimer);
    clearInterval(flushTimer);
    window.removeEventListener("hashchange", trackCurrentPage);
    window.removeEventListener("popstate", trackCurrentPage);
    document.removeEventListener("click", handleClick, { capture: true });
    window.removeEventListener("keydown", handleKeydown);
    window.removeEventListener("contextmenu", handleContextMenu);
    document.removeEventListener("copy", handleCopy);
    document.removeEventListener("visibilitychange", onVisibilityChange);
  };
}
