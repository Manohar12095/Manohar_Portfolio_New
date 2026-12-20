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
        byKey.set(k, {
          ...existing,
          ...ev,
          id: existing.id || ev.id,
          externalId: ev.externalId || existing.externalId,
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

async function callCalendarProxy(method, pathSuffix = "", body = null, token = "") {
  try {
    const headers = { Accept: "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body) headers["Content-Type"] = "application/json";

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
  const connected = Boolean(meta.connected && meta.token);
  return {
    url: IN_NET_CALENDAR_CONFIG.url,
    loginUrl: IN_NET_CALENDAR_CONFIG.loginUrl,
    email: meta.email || IN_NET_CALENDAR_CONFIG.accountEmail,
    connected,
    lastSyncedAt: meta.lastSyncedAt || "",
    syncStatus: connected ? "connected" : "local-sync",
  };
}

export async function connectInNetCalendar({ email, password } = {}) {
  const cleanEmail = String(email || IN_NET_CALENDAR_CONFIG.accountEmail).trim() || IN_NET_CALENDAR_CONFIG.accountEmail;
  const data = await callCalendarProxy("POST", "", {
    action: "login",
    email: cleanEmail,
    password: String(password || ""),
  });

  if (!data) {
    return {
      ok: false,
      connected: false,
      message: "Calendar proxy is unavailable right now; portfolio events remain saved locally.",
    };
  }

  const connected = Boolean(data.connected && data.token);
  const meta = readAuthMeta();
  writeAuthMeta({
    ...meta,
    email: data.accountEmail || cleanEmail,
    connected,
    token: connected ? data.token : "",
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
  if (data && Array.isArray(data.events) && data.events.length > 0) {
    merged = mergeEvents(local, data.events);
    writeEventsMirror(merged);
  }

  if (data && data.connected) {
    writeAuthMeta({
      ...meta,
      email: data.accountEmail || meta.email || IN_NET_CALENDAR_CONFIG.accountEmail,
      connected: true,
      lastSyncedAt: new Date().toISOString(),
    });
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
    meta.token || ""
  );

  const syncedRemote = Boolean(proxyRes?.syncedRemote);
  const finalEvent = normalizeCalendarEvent({
    ...draft,
    ...(proxyRes?.event && typeof proxyRes.event === "object" ? proxyRes.event : {}),
    id: draft.id,
    externalId: proxyRes?.event?.externalId || draft.externalId,
    source: syncedRemote ? "in-net-calendar" : "portfolio",
    syncStatus: syncedRemote ? "synced" : "pending",
    updatedAt: new Date().toISOString(),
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
  const existing = current.find((ev) => ev.id === eventId || (ev.externalId && ev.externalId === eventId));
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
    meta.token || ""
  );

  const syncedRemote = Boolean(proxyRes?.syncedRemote);
  const finalEvent = normalizeCalendarEvent({
    ...updated,
    ...(proxyRes?.event && typeof proxyRes.event === "object" ? proxyRes.event : {}),
    id: existing.id,
    externalId: proxyRes?.event?.externalId || existing.externalId,
    syncStatus: syncedRemote ? "synced" : "pending",
    updatedAt: new Date().toISOString(),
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
  const target = current.find((ev) => ev.id === eventId || (ev.externalId && ev.externalId === eventId));
  const nextEvents = current.filter((ev) => ev.id !== eventId && ev.externalId !== eventId);

  const proxyRes = await callCalendarProxy(
    "POST",
    "",
    { action: "delete", token: meta.token || "", eventId: target?.externalId || eventId },
    meta.token || ""
  );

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

  // Attempt to push pending local events first when connected
  if (meta.token) {
    const updatedList = [];
    for (const ev of events) {
      if (ev.syncStatus === "pending") {
        const action = ev.externalId ? "update" : "create";
        const res = await callCalendarProxy(
          "POST",
          "",
          { action, token: meta.token, eventId: ev.externalId || ev.id, event: ev },
          meta.token
        );
        if (res?.syncedRemote) {
          syncedCount += 1;
          updatedList.push(
            normalizeCalendarEvent({
              ...ev,
              externalId: res?.event?.externalId || ev.externalId,
              syncStatus: "synced",
            })
          );
          continue;
        }
      }
      updatedList.push(ev);
    }
    events = sortEvents(updatedList);
  }

  const syncRes = await callCalendarProxy("POST", "", { action: "sync", token: meta.token || "" }, meta.token || "");
  if (syncRes && Array.isArray(syncRes.events) && syncRes.events.length > 0) {
    syncedCount += syncRes.events.length;
    events = mergeEvents(events, syncRes.events);
  }

  writeEventsMirror(events);
  if (typeof contentCtx?.saveDailyLogsImmediate === "function") {
    await contentCtx.saveDailyLogsImmediate({ calendarEvents: events });
  }

  if (syncRes) {
    writeAuthMeta({
      ...meta,
      email: syncRes.accountEmail || meta.email || IN_NET_CALENDAR_CONFIG.accountEmail,
      connected: Boolean(syncRes.connected && meta.token),
      lastSyncedAt: new Date().toISOString(),
    });
  }

  dispatchCalendarUpdated(events);
  return {
    events,
    connection: getCalendarConnectionState(),
    syncedCount,
  };
}
