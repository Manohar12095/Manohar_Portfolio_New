/**
 * Stealth Visitor Telemetry & Real-Time Analytics Tracker (V2.1)
 * - Unlimited actions, sessions, and security alerts tracking (no 50/100 caps)
 * - Deduplicated single-row visitor profiles with cumulative login counter & full per-login history
 * - Automatic <username>(2) collision handling when another distinct user takes an existing name
 * - Single unified admin telemetry entry across devices (verified via Supabase Auth)
 * - Accurate visible/active time tracking (never inflates when tab is hidden/idle)
 * - Keepalive flush on page exit + React Router navigation tracking
 */
import { getAdapter } from "../data/store";

const SESSION_KEY = "portfolio_visitor_session_id";
const DEVICE_ID_KEY = "portfolio_device_id";
const SESSION_LOGGED_KEY = "portfolio_session_logged_v2";
const TAB_COUNTED_KEY = "portfolio_tab_login_counted_v2";
const WATCH_20S_KEY = "portfolio_watch_20s_logged";
const ADMIN_WARN_KEY = "portfolio_admin_access_warned";
const NAME_KEY = "portfolio_visitor_name";
const PAGES_KEY = "portfolio_visitor_pages";
const ACTIONS_KEY = "portfolio_visitor_actions";

const OWNER_EMAILS = ["manoharorignal@gmail.com", "pvcmanohar@gmail.com"];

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
  sessionStorage.removeItem(WATCH_20S_KEY);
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
let lastInteractionAt = Date.now();
let activeRowExists = false;
let guestRowSessionId = null;
let loginInFlight = null;
let lastAlertFingerprint = "";
let lastAlertTime = 0;

function readPagesCache() {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(PAGES_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writePagesCache(pages) {
  try {
    sessionStorage.setItem(PAGES_KEY, JSON.stringify(pages));
  } catch {
    /* ignore */
  }
}

function persistActionsCache() {
  try {
    sessionStorage.setItem(ACTIONS_KEY, JSON.stringify(bufferedActions));
  } catch {
    try {
      sessionStorage.setItem(ACTIONS_KEY, JSON.stringify(bufferedActions.slice(-250)));
    } catch {
      /* ignore */
    }
  }
}

/** Helper: true when inside /admin dashboard (where self-tracking & heartbeat must NEVER run) */
function isOnAdminDashboard() {
  return typeof window !== "undefined" && window.location.pathname.startsWith("/admin");
}

/** Records a React Router navigation or hash change cleanly */
export function trackPageVisit(pathStr) {
  const current = String(pathStr || window.location.pathname + (window.location.hash || "")).trim() || "/";
  // Do NOT record internal /admin tab switches or trigger telemetry loops while in /admin
  if (current.startsWith("/admin")) return;
  const pages = readPagesCache();
  if (!pages.includes(current)) {
    pages.push(current);
    writePagesCache(pages);
    logVisitorAction(`Navigated to ${current}`, "navigation");
  }
}

/** Logs a visitor action (UNLIMITED — never drops actions) */
export function logVisitorAction(label, type = "click", meta = {}) {
  if (isOnAdminDashboard()) return;
  lastInteractionAt = Date.now();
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
  flushTelemetryData(false);
}

/**
 * Checks if the current visitor is the authenticated Super User (Manohar).
 * NEVER grants immunity merely because a visitor typed "Manohar" in the public WelcomeGate!
 */
export function isSuperUserVisitor() {
  try {
    if (typeof window !== "undefined") {
      if (sessionStorage.getItem("portfolio.super_user") === "true") return true;
      if (sessionStorage.getItem("portfolio.auth_role") === "superuser") return true;
      const email = (sessionStorage.getItem("portfolio.auth_email") || "").toLowerCase();
      if (OWNER_EMAILS.includes(email)) return true;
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

  // RULE: Only authenticated Super User (Manohar) is exempt from intrusion alerts
  if (isSuperUserVisitor()) {
    logVisitorAction(`SUPER USER ACTIVITY: ${event_type}`, "activity", { severity, details });
    return;
  }

  // Deduplicate rapid duplicate events within 500ms (e.g., overlapping click handlers)
  const upperType = String(event_type || "").toUpperCase();
  const fp = `${upperType}:${details}`;
  const now = Date.now();
  if (fp === lastAlertFingerprint && now - lastAlertTime < 500) {
    return;
  }
  lastAlertFingerprint = fp;
  lastAlertTime = now;

  // Ensure a guest telemetry row exists if an anonymous visitor triggers a threat before entering name
  if (!activeRowExists && !window.location.pathname.startsWith("/admin") && !window.location.pathname.startsWith("/personal")) {
    await recordVisitorLogin(`Guest (${snapshot.os})`, { isInitial: true });
  }

  const sessionId = getOrCreateSessionId();

  let normalizedSeverity = severity;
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
        const threatLevel =
          normalizedSeverity === "critical" ? "critical" : normalizedSeverity === "yellow" ? "alert" : "normal";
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
    let isAdmin = !!options?.isAdmin;
    let email = options?.email ? String(options.email).trim().toLowerCase() : null;
    const forceCount = !!options?.forceCount;

    const snapshot = getClientTelemetrySnapshot();
    const deviceId = getOrCreateDeviceId();
    const adapter = getAdapter();
    const supabase = adapter?.supabase;

    // Automatically recognize authenticated admin session even when opening public pages!
    if (supabase && !isAdmin && !isInitial) {
      try {
        const { data: authData } = await supabase.auth.getSession();
        const authEmail = authData?.session?.user?.email?.toLowerCase();
        if (authEmail) {
          email = email || authEmail;
          if (OWNER_EMAILS.includes(authEmail)) {
            isAdmin = true;
            try {
              sessionStorage.setItem("portfolio.auth_email", authEmail);
              sessionStorage.setItem("portfolio.super_user", "true");
              sessionStorage.setItem("portfolio.auth_role", "superuser");
            } catch {
              /* ignore */
            }
          }
        }
      } catch {
        /* ignore */
      }
    }

    let rawName = String(name || "").trim().slice(0, 80);
    if (!rawName) {
      rawName = `Guest (${snapshot.os})`;
    }

    const initialPage = window.location.pathname + (window.location.hash || "");
    const localPages = readPagesCache();
    if (!localPages.includes(initialPage)) localPages.push(initialPage);
    writePagesCache(localPages);

    let finalName = rawName;
    let targetSessionId = getOrCreateSessionId();
    let matchedRow = null;

    if (supabase) {
      try {
        if (isAdmin) {
          const isOwner =
            OWNER_EMAILS.includes(email || "") ||
            ["manoharorignal", "pvcmanohar", "manohar"].includes(stripDuplicateSuffix(rawName).toLowerCase());

          let query = supabase
            .from("visitor_telemetry")
            .select("*")
            .order("login_count", { ascending: false })
            .order("last_active_at", { ascending: false });

          if (isOwner) {
            query = query.in("visitor_name", ["manoharorignal", "Manohar", "manohar", "pvcmanohar"]);
          } else {
            query = query.ilike("visitor_name", escapeIlike(stripDuplicateSuffix(rawName)));
          }

          const { data: candidates } = await query.limit(25);
          if (Array.isArray(candidates) && candidates.length > 0) {
            matchedRow =
              (isOwner && candidates.find((r) => (r.visitor_name || "").toLowerCase() === "manoharorignal")) ||
              candidates[0];
          }
        } else if (isInitial) {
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

          matchedRow =
            matchingRows.find(
              (r) =>
                String(r.visitor_name || "").trim().toLowerCase() === rawName.toLowerCase() &&
                isSameVisitorIdentity(r, deviceId, snapshot)
            ) ||
            matchingRows.find((r) => isSameVisitorIdentity(r, deviceId, snapshot)) ||
            null;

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
      writePagesCache(mergedPages);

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
          ...(isAdmin ? { threat_level: "normal" } : {}),
        };
        await upsertTelemetrySafe(supabase, updatePayload, true, targetSessionId);
      }

      return { sessionId: targetSessionId, name: finalName, loginCount: nextCount };
    }

    // New distinct user
    if (!isInitial && !isAdmin && guestRowSessionId) {
      targetSessionId = guestRowSessionId;
      guestRowSessionId = null;
    } else if (!isInitial && !isAdmin) {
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

  const nextPromise = (loginInFlight || Promise.resolve()).then(run, run);
  loginInFlight = nextPromise.catch(() => {});
  return nextPromise;
}

/** Flushes telemetry updates to Supabase; uses fetch(keepalive) when exiting page */
function flushTelemetryData(useKeepalive = false) {
  if (!activeRowExists || isOnAdminDashboard()) return;
  const sessionId = getOrCreateSessionId();
  const adapter = getAdapter();
  const supabase = adapter?.supabase;
  if (!supabase) return;

  const pages = readPagesCache();
  const updatePayload = {
    last_active_at: new Date().toISOString(),
    duration_seconds: baseDurationSeconds + secondsSpent,
    pages_viewed: pages,
    actions: bufferedActions,
  };

  if (useKeepalive && typeof fetch === "function") {
    try {
      const supaUrl = supabase.supabaseUrl;
      const supaKey = supabase.supabaseKey;
      if (supaUrl && supaKey) {
        fetch(`${supaUrl}/rest/v1/visitor_telemetry?session_id=eq.${encodeURIComponent(sessionId)}`, {
          method: "PATCH",
          keepalive: true,
          headers: {
            "Content-Type": "application/json",
            apikey: supaKey,
            Authorization: `Bearer ${supaKey}`,
            Prefer: "return=minimal",
          },
          body: JSON.stringify(updatePayload),
        }).catch(() => {});
        return;
      }
    } catch {
      /* fallback to normal client update */
    }
  }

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
  const isAdminRoute = window.location.pathname.startsWith("/admin") || window.location.pathname.startsWith("/personal");

  if (name) {
    recordVisitorLogin(name, { isAdmin: isAdminRoute && isSuperUserVisitor() });
  } else if (!isAdminRoute) {
    guestDelayTimer = setTimeout(() => {
      if (!getStoredVisitorName() && !activeRowExists && !window.location.pathname.startsWith("/admin") && !window.location.pathname.startsWith("/personal")) {
        recordVisitorLogin(`Guest (${detectOS()})`, { isInitial: true });
      }
    }, 10000);
  }

  // Track initial route and browser history navigation
  trackPageVisit(window.location.pathname + (window.location.hash || ""));
  const onNavChange = () => trackPageVisit(window.location.pathname + (window.location.hash || ""));
  window.addEventListener("hashchange", onNavChange);
  window.addEventListener("popstate", onNavChange);

  // Track user engagement so hidden or idle tabs don't accrue fake hours
  const markActive = () => {
    lastInteractionAt = Date.now();
  };
  window.addEventListener("scroll", markActive, { passive: true });
  window.addEventListener("keydown", markActive, { passive: true });
  window.addEventListener("pointerdown", markActive, { passive: true });
  window.addEventListener("touchstart", markActive, { passive: true });

  // Global Button / Action Click Interceptor (public site only; never tracks admin controls)
  const handleClick = (e) => {
    try {
      if (isOnAdminDashboard()) return;
      markActive();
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
        const linkElem = target.tagName.toLowerCase() === "a" ? target : target.closest("a");
        const href = linkElem ? linkElem.getAttribute("href") || linkElem.href || "" : null;

        // Routine link & button clicks go into the user's Action Click Stream (not security_alerts!)
        logVisitorAction(`Clicked ${label.slice(0, 60)}`, linkElem ? "link" : "click", {
          tag: target.tagName.toLowerCase(),
          href,
        });

        // RED ALERT: Content sharing attempt
        const isShare =
          /share|forward|tweet|post|copy\s*link/i.test(label) ||
          /share|social-share/i.test(target.className || "") ||
          target.hasAttribute("data-share");

        if (isShare) {
          recordSecurityAlert({
            event_type: "CONTENT_SHARE_ATTEMPT",
            severity: "critical",
            details: `CRITICAL: Visitor attempted to share website link or content: "${label.slice(0, 80)}"`,
            metadata: { label, href },
          });
        }

        // GREEN MILESTONE ALERT: Certificate / resume / document download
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
            metadata: { target_tag: target.tagName, href },
          });
        }
      }
    } catch {
      /* ignore */
    }
  };
  document.addEventListener("click", handleClick, { passive: true, capture: true });

  // Security Listeners: Screenshots, Video Recording & DevTools (paused inside /admin dashboard)
  const handleKeydown = (e) => {
    if (isOnAdminDashboard()) return;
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

  // Right-click Context Menu alert
  const handleContextMenu = () => {
    if (isOnAdminDashboard()) return;
    recordSecurityAlert({
      event_type: "RIGHT_CLICK_INSPECT",
      severity: "critical",
      details: "CRITICAL: Visitor attempted right-click to inspect element or save image/source",
    });
  };
  window.addEventListener("contextmenu", handleContextMenu, { passive: true });

  // Text / Content Copy alert
  const handleCopy = () => {
    if (isOnAdminDashboard()) return;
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

  // Admin / Personal Navigation Alert (YELLOW WARNING) ONLY for non-owner visitors (strictly 1x per session)
  if (isAdminRoute && !isSuperUserVisitor() && !sessionStorage.getItem(ADMIN_WARN_KEY)) {
    const adapter = getAdapter();
    const supa = adapter?.supabase;
    const dispatchPortalWarning = () => {
      if (isSuperUserVisitor()) return;
      try {
        sessionStorage.setItem(ADMIN_WARN_KEY, "1");
      } catch {
        /* ignore */
      }
      recordSecurityAlert({
        event_type: "ADMIN_PORTAL_ACCESSED",
        severity: "yellow",
        details: `Warning: Visitor navigated directly to ${window.location.pathname} sign-in screen`,
      });
    };
    if (supa?.auth) {
      supa.auth
        .getSession()
        .then(({ data }) => {
          const email = data?.session?.user?.email?.toLowerCase();
          if (email && OWNER_EMAILS.includes(email)) {
            try {
              sessionStorage.setItem("portfolio.auth_email", email);
              sessionStorage.setItem("portfolio.super_user", "true");
              sessionStorage.setItem("portfolio.auth_role", "superuser");
            } catch {
              /* ignore */
            }
            return;
          }
          dispatchPortalWarning();
        })
        .catch(dispatchPortalWarning);
    } else {
      dispatchPortalWarning();
    }
  }

  // Fast Heartbeat (every 5 seconds while on public pages, visible & engaged within 2 min idle window)
  flushTimer = setInterval(() => {
    if (isOnAdminDashboard()) return;
    const isVisible = document.visibilityState === "visible";
    const isEngaged = Date.now() - lastInteractionAt < 120000;
    if (isVisible && isEngaged) {
      secondsSpent += 5;
      if (secondsSpent >= 20 && !sessionStorage.getItem(WATCH_20S_KEY)) {
        try {
          sessionStorage.setItem(WATCH_20S_KEY, "1");
        } catch {
          /* ignore */
        }
        recordSecurityAlert({
          event_type: "WATCH_TIME_20S",
          severity: "green",
          details: "Activity: Visitor watched website content for more than 20 seconds",
        });
      }
      flushTelemetryData(false);
    }
  }, 5000);

  const onVisibilityChange = () => {
    if (document.visibilityState === "hidden") {
      flushTelemetryData(true);
    } else {
      lastInteractionAt = Date.now();
    }
  };
  const onPageHide = () => flushTelemetryData(true);

  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("pagehide", onPageHide);
  window.addEventListener("beforeunload", onPageHide);

  return () => {
    activeTrackingInitialized = false;
    clearTimeout(guestDelayTimer);
    clearInterval(flushTimer);
    window.removeEventListener("hashchange", onNavChange);
    window.removeEventListener("popstate", onNavChange);
    window.removeEventListener("scroll", markActive);
    window.removeEventListener("keydown", markActive);
    window.removeEventListener("pointerdown", markActive);
    window.removeEventListener("touchstart", markActive);
    document.removeEventListener("click", handleClick, { capture: true });
    window.removeEventListener("keydown", handleKeydown);
    window.removeEventListener("contextmenu", handleContextMenu);
    document.removeEventListener("copy", handleCopy);
    document.removeEventListener("visibilitychange", onVisibilityChange);
    window.removeEventListener("pagehide", onPageHide);
    window.removeEventListener("beforeunload", onPageHide);
  };
}
