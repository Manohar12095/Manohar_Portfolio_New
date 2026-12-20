import { getSupabaseClient } from "./supabaseSingleton";

const EVENTS_STORAGE_KEY = "portfolio.calendar_events.v1";
const AUTH_STORAGE_KEY = "portfolio.innet_calendar_auth.v1";
export const CALENDAR_UPDATED_EVENT = "portfolio:calendar-updated";

export const IN_NET_CALENDAR_CONFIG = {
  url: "https://in-net-calendar.vercel.app",
  loginUrl: "https://in-net-calendar.vercel.app/login",
  accountEmail: "manoharorignal@gmail.com",
};

function makeEventId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `cal_${crypto.randomUUID()}`;
  }
  return `cal_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function normalizeCalendarEvent(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const nowIso = new Date().toISOString();
  const rawDate = src.date || nowIso.slice(0, 10);
  const date = typeof rawDate === "string" && /^\d{4}-\d{2}-\d{2}/.test(rawDate.trim())
    ? rawDate.trim().slice(0, 10)
    : nowIso.slice(0, 10);

  const id = typeof src.id === "string" && src.id.trim() ? src.id.trim() : makeEventId();
  const externalId = typeof src.externalId === "string" ? src.externalId.trim() : "";

  return {
    id,
    externalId,
    title: String(src.title || "Untitled Event").trim() || "Untitled Event",
    date,
    startTime: typeof src.startTime === "string" ? src.startTime.trim().slice(0, 16) : "",
    endTime: typeof src.endTime === "string" ? src.endTime.trim().slice(0, 16) : "",
    description: typeof src.description === "string" ? src.description.trim() : "",
    category: typeof src.category === "string" && src.category.trim() ? src.category.trim() : "General",
    source: src.source === "in-net-calendar" ? "in-net-calendar" : "portfolio",
    syncStatus: src.syncStatus === "synced" ? "synced" : "pending",
    updatedAt: typeof src.updatedAt === "string" && src.updatedAt ? src.updatedAt : nowIso,
  };
}

function readAuthMeta() {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(AUTH_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeAuthMeta(next) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
}

function updateAuthFromProxy(proxyRes, fallbackMeta = {}) {
  const meta = { ...readAuthMeta(), ...fallbackMeta };
  if (!proxyRes || typeof proxyRes !== "object") return meta;
  const next = { ...meta };
  if (proxyRes.authMode) {
    next.authMode = proxyRes.authMode;
  }
  if (typeof proxyRes.connected === "boolean") {
    next.connected = proxyRes.connected;
    if (proxyRes.connected === false) {
      next.serverConnected = false;
      next.authMode = "";
      if (proxyRes.requiresAuth) {
        next.token = "";
      }
    } else if (proxyRes.authMode === "api-key") {
      next.serverConnected = true;
    } else if (proxyRes.authMode === "session") {
      next.serverConnected = false;
    }
  }
  if (proxyRes.connected && proxyRes.token) {
    next.token = proxyRes.token;
  }
  if (proxyRes.accountEmail) {
    next.email = proxyRes.accountEmail;
  }
  if (proxyRes.connected || proxyRes.syncedRemote) {
    next.lastSyncedAt = new Date().toISOString();
  }
  writeAuthMeta(next);
  return next;
}

function readEventsMirror() {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(EVENTS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.events) ? parsed.events : null;
    return list ? list.map(normalizeCalendarEvent) : null;
  } catch {
    return null;
  }
}

function writeEventsMirror(events) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(EVENTS_STORAGE_KEY, JSON.stringify(events));
  } catch {
    /* ignore */
  }
}

function dispatchCalendarUpdated(events) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(CALENDAR_UPDATED_EVENT, { detail: { events } }));
}

function eventMatchesId(ev, eventId) {
  if (!ev || !eventId) return false;
  const target = String(eventId).trim();
  if (!target) return false;
  if (ev.id === target) return true;
  const targetBare = target.replace(/^innet_/, "");
  const extBare = String(ev.externalId || "").replace(/^innet_/, "");
  if (extBare && (extBare === target || extBare === targetBare)) return true;
  const idBare = String(ev.id || "").replace(/^innet_/, "");
  const remoteStyleTarget = target.startsWith("innet_") || String(ev.id || "").startsWith("innet_");
  return remoteStyleTarget && idBare === targetBare;
}

function sortEvents(events) {
  return [...events].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    if (a.startTime !== b.startTime) return a.startTime.localeCompare(b.startTime);
    return (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0);
  });
}

function mergeEvents(primary = [], secondary = []) {
  const byKey = new Map();
  const keyOf = (ev) => (ev.externalId ? `ext:${ev.externalId}` : `id:${ev.id}`);

  for (const raw of primary) {
    const ev = normalizeCalendarEvent(raw);
    byKey.set(keyOf(ev), ev);
  }
  for (const raw of secondary) {
    const ev = normalizeCalendarEvent(raw);
    const k = keyOf(ev);
    const existing = byKey.get(k);
    if (!existing) {
      byKey.set(k, ev);
    } else {
      const existingTs = Date.parse(existing.updatedAt) || 0;
      const evTs = Date.parse(ev.updatedAt) || 0;
      if (evTs >= existingTs) {
        const existingCategory = existing.category && existing.category !== "General" ? existing.category : "";
        const evCategory = ev.category && ev.category !== "General" ? ev.category : "";
        byKey.set(k, {
          ...existing,
          ...ev,
          id: existing.id || ev.id,
          externalId: ev.externalId || existing.externalId,
          // Portfolio categories are local-only; In-Net Calendar returns "General".
          category: evCategory || existingCategory || "General",
        });
      }
    }
  }
  return sortEvents(Array.from(byKey.values()));
}

function loadLocalEvents(content) {
  const contentEvents = Array.isArray(content?.dailyLogs?.calendarEvents)
    ? content.dailyLogs.calendarEvents.map(normalizeCalendarEvent)
    : [];
  const mirrorEvents = readEventsMirror();
  if (mirrorEvents === null) return sortEvents(contentEvents);
  if (!contentEvents.length) return sortEvents(mirrorEvents);
  return mergeEvents(contentEvents, mirrorEvents);
}

async function getAdminAccessToken() {
  try {
    const client = getSupabaseClient();
    const { data } = await client.auth.getSession();
    return data?.session?.access_token || "";
  } catch {
    return "";
  }
}

export async function getCalendarAdminState() {
  try {
    const client = getSupabaseClient();
    const { data } = await client.auth.getSession();
    const session = data?.session;
    if (!session?.access_token || !session?.user) {
      return { canManage: false, email: "", role: "" };
    }
    const email = String(session.user.email || "").trim().toLowerCase();
    if (email === "manoharorignal@gmail.com" || email === "pvcmanohar@gmail.com") {
      return { canManage: true, email, role: "superuser" };
    }
    if (!email) return { canManage: false, email: "", role: "" };
    const { data: roleRow, error } = await client
      .from("admin_roles")
      .select("role, is_blocked")
      .eq("email", email)
      .maybeSingle();
    if (error || !roleRow || roleRow.is_blocked) {
      return { canManage: false, email, role: "" };
    }
    const role = String(roleRow.role || "viewer").trim().toLowerCase();
    return { canManage: role !== "viewer", email, role };
  } catch {
    return { canManage: false, email: "", role: "" };
  }
}

async function callCalendarProxy(method, pathSuffix = "", body = null, token = "", options = {}) {
  try {
    const headers = { Accept: "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body) headers["Content-Type"] = "application/json";
    if (options?.admin) {
      const adminToken = await getAdminAccessToken();
      if (adminToken) headers["x-portfolio-admin-token"] = adminToken;
    }

    const res = await fetch(`/api/in-net-calendar${pathSuffix}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export function getCalendarConnectionState() {
  const meta = readAuthMeta();
  const connected = Boolean(meta.connected);
  return {
    url: IN_NET_CALENDAR_CONFIG.url,
    loginUrl: IN_NET_CALENDAR_CONFIG.loginUrl,
    email: meta.email || IN_NET_CALENDAR_CONFIG.accountEmail,
    connected,
    serverConnected: Boolean(meta.serverConnected),
    authMode: meta.authMode || (connected ? "session" : ""),
    lastSyncedAt: meta.lastSyncedAt || "",
    syncStatus: connected ? "connected" : "local-sync",
  };
}

export async function connectInNetCalendar({ email, password } = {}) {
  const cleanEmail = String(email || IN_NET_CALENDAR_CONFIG.accountEmail).trim() || IN_NET_CALENDAR_CONFIG.accountEmail;
  const data = await callCalendarProxy(
    "POST",
    "",
    {
      action: "login",
      email: cleanEmail,
      password: String(password || ""),
    },
    "",
    { admin: true }
  );

  if (!data) {
    return {
      ok: false,
      connected: false,
      message: "Calendar proxy is unavailable right now; portfolio events remain saved locally.",
    };
  }

  const connected = Boolean(data.connected);
  const meta = readAuthMeta();
  const token = connected ? data.token || (data.authMode === "api-key" ? "" : meta.token || "") : "";
  const authMode = connected ? data.authMode || (token ? "session" : "api-key") : "";
  writeAuthMeta({
    ...meta,
    email: data.accountEmail || cleanEmail,
    connected,
    token,
    authMode,
    serverConnected: connected && authMode === "api-key",
    lastSyncedAt: connected ? new Date().toISOString() : meta.lastSyncedAt || "",
  });

  dispatchCalendarUpdated(loadLocalEvents(null));
  return {
    ok: Boolean(data.ok),
    connected,
    message: data.message || (connected ? "Connected to In-Net Calendar." : "Requires authentication on In-Net Calendar."),
  };
}

export function disconnectInNetCalendar() {
  const meta = readAuthMeta();
  writeAuthMeta({
    email: meta.email || IN_NET_CALENDAR_CONFIG.accountEmail,
    connected: false,
    serverConnected: false,
    authMode: "",
    token: "",
    lastSyncedAt: meta.lastSyncedAt || "",
  });
  dispatchCalendarUpdated(loadLocalEvents(null));
}

export async function fetchCalendarEvents({ month = "", content = null } = {}) {
  const local = loadLocalEvents(content);
  const meta = readAuthMeta();
  const qs = month ? `?month=${encodeURIComponent(month)}` : "";
  const data = await callCalendarProxy("GET", qs, null, meta.token || "");

  let merged = local;
  const scopedMonth = month ? String(month).slice(0, 7) : "";
  if (data && data.connected && Array.isArray(data.events)) {
    const remoteEvents = data.events.map(normalizeCalendarEvent);
    const remoteExtIds = new Set(remoteEvents.map((ev) => ev.externalId).filter(Boolean));
    const keptLocal = local.filter((ev) => {
      if (ev.source !== "in-net-calendar" || ev.syncStatus !== "synced") return true;
      if (scopedMonth && !ev.date.startsWith(scopedMonth)) return true;
      return Boolean(ev.externalId && remoteExtIds.has(ev.externalId));
    });
    merged = mergeEvents(remoteEvents, keptLocal);
    writeEventsMirror(merged);
  }

  if (data) {
    updateAuthFromProxy(data, meta);
  }

  const filtered = month ? merged.filter((ev) => ev.date.startsWith(String(month).slice(0, 7))) : merged;
  return {
    events: filtered,
    connection: getCalendarConnectionState(),
  };
}

export async function createCalendarEvent(eventInput, contentCtx = null) {
  const current = loadLocalEvents(contentCtx?.content);
  const meta = readAuthMeta();
  const draft = normalizeCalendarEvent({
    ...eventInput,
    id: eventInput?.id || makeEventId(),
    source: "portfolio",
    syncStatus: "pending",
    updatedAt: new Date().toISOString(),
  });

  const proxyRes = await callCalendarProxy(
    "POST",
    "",
    { action: "create", token: meta.token || "", event: draft },
    meta.token || "",
    { admin: true }
  );

  if (proxyRes) updateAuthFromProxy(proxyRes, meta);

  const syncedRemote = Boolean(proxyRes?.syncedRemote);
  const remoteEvent = proxyRes?.event && typeof proxyRes.event === "object" ? proxyRes.event : {};
  const finalEvent = normalizeCalendarEvent({
    ...draft,
    ...remoteEvent,
    id: draft.id,
    externalId: remoteEvent.externalId || draft.externalId,
    category: draft.category,
    source: syncedRemote ? "in-net-calendar" : "portfolio",
    syncStatus: syncedRemote ? "synced" : "pending",
    updatedAt: syncedRemote && remoteEvent.updatedAt ? remoteEvent.updatedAt : new Date().toISOString(),
  });

  const nextEvents = sortEvents([...current.filter((e) => e.id !== finalEvent.id), finalEvent]);
  writeEventsMirror(nextEvents);

  if (typeof contentCtx?.saveDailyLogsImmediate === "function") {
    await contentCtx.saveDailyLogsImmediate({ calendarEvents: nextEvents });
  }

  dispatchCalendarUpdated(nextEvents);
  return { event: finalEvent, events: nextEvents, syncedRemote };
}

export async function updateCalendarEvent(eventId, patch, contentCtx = null) {
  const current = loadLocalEvents(contentCtx?.content);
  const meta = readAuthMeta();
  const existing = current.find((ev) => eventMatchesId(ev, eventId));
  if (!existing) {
    return createCalendarEvent({ ...patch, id: eventId || makeEventId() }, contentCtx);
  }

  const updated = normalizeCalendarEvent({
    ...existing,
    ...patch,
    id: existing.id,
    externalId: existing.externalId,
    syncStatus: "pending",
    updatedAt: new Date().toISOString(),
  });

  const proxyRes = await callCalendarProxy(
    "POST",
    "",
    { action: "update", token: meta.token || "", eventId: existing.externalId || existing.id, event: updated },
    meta.token || "",
    { admin: true }
  );

  if (proxyRes) updateAuthFromProxy(proxyRes, meta);

  const syncedRemote = Boolean(proxyRes?.syncedRemote);
  const remoteEvent = proxyRes?.event && typeof proxyRes.event === "object" ? proxyRes.event : {};
  const finalEvent = normalizeCalendarEvent({
    ...updated,
    ...remoteEvent,
    id: existing.id,
    externalId: remoteEvent.externalId || existing.externalId,
    category: updated.category,
    source: syncedRemote ? "in-net-calendar" : "portfolio",
    syncStatus: syncedRemote ? "synced" : "pending",
    updatedAt: syncedRemote && remoteEvent.updatedAt ? remoteEvent.updatedAt : new Date().toISOString(),
  });

  const nextEvents = sortEvents(current.map((ev) => (ev.id === existing.id ? finalEvent : ev)));
  writeEventsMirror(nextEvents);

  if (typeof contentCtx?.saveDailyLogsImmediate === "function") {
    await contentCtx.saveDailyLogsImmediate({ calendarEvents: nextEvents });
  }

  dispatchCalendarUpdated(nextEvents);
  return { event: finalEvent, events: nextEvents, syncedRemote };
}

export async function deleteCalendarEvent(eventId, contentCtx = null) {
  const current = loadLocalEvents(contentCtx?.content);
  const meta = readAuthMeta();
  const target = current.find((ev) => eventMatchesId(ev, eventId));
  const nextEvents = current.filter((ev) => !eventMatchesId(ev, eventId));

  const proxyRes = await callCalendarProxy(
    "POST",
    "",
    { action: "delete", token: meta.token || "", eventId: target?.externalId || eventId },
    meta.token || "",
    { admin: true }
  );

  if (proxyRes) updateAuthFromProxy(proxyRes, meta);

  writeEventsMirror(nextEvents);

  if (typeof contentCtx?.saveDailyLogsImmediate === "function") {
    await contentCtx.saveDailyLogsImmediate({ calendarEvents: nextEvents });
  }

  dispatchCalendarUpdated(nextEvents);
  return { events: nextEvents, syncedRemote: Boolean(proxyRes?.syncedRemote) };
}

export async function syncCalendarEvents(contentCtx = null) {
  let events = loadLocalEvents(contentCtx?.content);
  const meta = readAuthMeta();
  let syncedCount = 0;

  // Attempt to push pending local events first. The proxy may hold a
  // server-side session (env password/token) even when the client has no token.
  const updatedList = [];
  let lastProxyRes = null;
  for (const ev of events) {
    if (ev.syncStatus === "pending") {
      const action = ev.externalId ? "update" : "create";
      const res = await callCalendarProxy(
        "POST",
        "",
        { action, token: meta.token || "", eventId: ev.externalId || ev.id, event: ev },
        meta.token || "",
        { admin: true }
      );
      if (res) lastProxyRes = res;
      if (res?.syncedRemote) {
        syncedCount += 1;
        const remoteEvent = res?.event && typeof res.event === "object" ? res.event : {};
        updatedList.push(
          normalizeCalendarEvent({
            ...ev,
            ...remoteEvent,
            id: ev.id,
            externalId: remoteEvent.externalId || ev.externalId,
            category: ev.category,
            source: "in-net-calendar",
            syncStatus: "synced",
            updatedAt: remoteEvent.updatedAt || new Date().toISOString(),
          })
        );
        continue;
      }
    }
    updatedList.push(ev);
  }
  events = sortEvents(updatedList);

  const syncRes = await callCalendarProxy(
    "POST",
    "",
    { action: "sync", token: meta.token || "" },
    meta.token || "",
    { admin: true }
  );
  if (syncRes && syncRes.connected && Array.isArray(syncRes.events)) {
    const remoteEvents = syncRes.events.map(normalizeCalendarEvent);
    const remoteExtIds = new Set(remoteEvents.map((ev) => ev.externalId).filter(Boolean));
    const remainingLocal = events.filter((ev) => {
      if (ev.source !== "in-net-calendar" || ev.syncStatus !== "synced") return true;
      return Boolean(ev.externalId && remoteExtIds.has(ev.externalId));
    });
    syncedCount += remoteEvents.length;
    events = mergeEvents(remoteEvents, remainingLocal);
  }

  writeEventsMirror(events);
  if (typeof contentCtx?.saveDailyLogsImmediate === "function") {
    await contentCtx.saveDailyLogsImmediate({ calendarEvents: events });
  }

  const authRes = syncRes || lastProxyRes;
  if (authRes) {
    updateAuthFromProxy(authRes, meta);
  }

  dispatchCalendarUpdated(events);
  return {
    events,
    connection: getCalendarConnectionState(),
    syncedCount,
  };
}
