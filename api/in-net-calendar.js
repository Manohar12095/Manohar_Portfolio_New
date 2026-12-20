const DEFAULT_CALENDAR_URL = "https://in-net-calendar.vercel.app";
const DEFAULT_SUPABASE_URL = "https://ulaieofxhgqsdfnrytmh.supabase.co";
// Public publishable key used by the live In-Net Calendar web client.
const DEFAULT_ANON_KEY = "sb_publishable_Cui4Oy6ooZavV7gPwIN51A_HTZp4aUF";
const DEFAULT_PORTFOLIO_SUPABASE_URL = "https://sqbrczfojykfhfugbisr.supabase.co";
const DEFAULT_PORTFOLIO_ANON_KEY = "sb_publishable_2sr3UUxFtn5ypkr8tCHWpA_Oxr6FMdl";
const DEFAULT_ACCOUNT_EMAIL = "manoharorignal@gmail.com";
const DEFAULT_TIME_ZONE = "Asia/Kolkata";
const OWNER_EMAILS = new Set(["manoharorignal@gmail.com", "pvcmanohar@gmail.com"]);

function getEnvConfig(envSource = process.env) {
  const env = envSource || {};
  const url = String(env.IN_NET_CALENDAR_URL || DEFAULT_CALENDAR_URL).replace(/\/+$/, "");
  const supabaseUrl = String(env.IN_NET_CALENDAR_SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/+$/, "");
  const anonKey = String(env.IN_NET_CALENDAR_ANON_KEY || DEFAULT_ANON_KEY).trim();
  const accountEmail = String(env.IN_NET_CALENDAR_EMAIL || DEFAULT_ACCOUNT_EMAIL).trim() || DEFAULT_ACCOUNT_EMAIL;
  const accountPassword = String(env.IN_NET_CALENDAR_PASSWORD || "").trim();
  const apiKey = String(env.IN_NET_CALENDAR_API_KEY || "").trim();
  const timeZone = String(env.IN_NET_CALENDAR_TIMEZONE || DEFAULT_TIME_ZONE).trim() || DEFAULT_TIME_ZONE;
  const portfolioSupabaseUrl = String(env.VITE_SUPABASE_URL || env.SUPABASE_URL || DEFAULT_PORTFOLIO_SUPABASE_URL).replace(/\/+$/, "");
  const portfolioAnonKey = String(
    env.VITE_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY || env.SUPABASE_PUBLISHABLE_KEY || DEFAULT_PORTFOLIO_ANON_KEY
  ).trim();
  return {
    url,
    loginUrl: `${url}/login`,
    supabaseUrl,
    anonKey,
    accountEmail,
    accountPassword,
    apiKey,
    timeZone,
    portfolioSupabaseUrl,
    portfolioAnonKey,
  };
}

function sendJson(res, statusCode, payload) {
  if (typeof res.status === "function" && typeof res.json === "function") {
    return res.status(statusCode).json(payload);
  }
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === "object") return req.body;
    if (typeof req.body === "string") {
      try {
        return JSON.parse(req.body);
      } catch {
        return {};
      }
    }
  }

  return new Promise((resolve) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
    req.on("error", () => resolve({}));
  });
}

function getQueryMonth(req) {
  if (req.query && typeof req.query.month === "string") {
    return req.query.month.trim();
  }
  try {
    const parsed = new URL(req.url || "/", "http://localhost");
    return (parsed.searchParams.get("month") || "").trim();
  } catch {
    return "";
  }
}

function extractBearerToken(req, body) {
  const auth = req.headers?.authorization || req.headers?.Authorization || "";
  if (typeof auth === "string" && auth.toLowerCase().startsWith("bearer ")) {
    const tok = auth.slice(7).trim();
    if (tok) return tok;
  }
  const headerTok = req.headers?.["x-in-net-token"];
  if (typeof headerTok === "string" && headerTok.trim()) return headerTok.trim();
  if (body && typeof body.token === "string" && body.token.trim()) return body.token.trim();
  return "";
}

function extractAdminToken(req, body) {
  const headerTok = req.headers?.["x-portfolio-admin-token"];
  if (typeof headerTok === "string" && headerTok.trim()) return headerTok.trim();
  if (body && typeof body.adminToken === "string" && body.adminToken.trim()) return body.adminToken.trim();
  return "";
}

// Calendar mutations are privileged because the server-side In-Net API key can
// edit the owner's real calendar. Only authenticated portfolio admins (owner or
// non-viewer, non-blocked admin_roles users) may create, update, or delete events.
async function verifyPortfolioAdmin(cfg, adminToken) {
  const token = String(adminToken || "").trim();
  if (!token || !cfg.portfolioSupabaseUrl || !cfg.portfolioAnonKey) {
    return { ok: false, email: "", role: "", reason: "missing_token" };
  }
  try {
    const userRes = await fetchWithTimeout(
      `${cfg.portfolioSupabaseUrl}/auth/v1/user`,
      {
        method: "GET",
        headers: {
          apikey: cfg.portfolioAnonKey,
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
        },
      },
      10000
    );
    if (!userRes.ok) return { ok: false, email: "", role: "", reason: "invalid_token" };
    const user = await userRes.json().catch(() => null);
    const email = String(user?.email || "").trim().toLowerCase();
    if (!email || !user?.id) return { ok: false, email: "", role: "", reason: "invalid_token" };

    if (OWNER_EMAILS.has(email)) {
      return { ok: true, email, role: "superuser" };
    }

    const roleUrl = `${cfg.portfolioSupabaseUrl}/rest/v1/admin_roles?select=role,is_blocked&email=eq.${encodeURIComponent(email)}&limit=1`;
    const roleRes = await fetchWithTimeout(
      roleUrl,
      {
        method: "GET",
        headers: {
          apikey: cfg.portfolioAnonKey,
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
        },
      },
      10000
    );
    if (!roleRes.ok) return { ok: false, email, role: "", reason: "role_lookup_failed" };
    const rows = await roleRes.json().catch(() => null);
    const roleRow = Array.isArray(rows) ? rows[0] : null;
    if (!roleRow || roleRow.is_blocked) return { ok: false, email, role: "", reason: "not_admin" };
    const role = String(roleRow.role || "viewer").trim().toLowerCase();
    if (role === "viewer") return { ok: false, email, role, reason: "viewer_read_only" };
    return { ok: true, email, role: role || "editor" };
  } catch {
    return { ok: false, email: "", role: "", reason: "verification_unavailable" };
  }
}

function pickString(...values) {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

function pad2(value) {
  return String(value).padStart(2, "0");
}

function isValidTimeZone(timeZone) {
  if (!timeZone) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

function getZonedParts(date, timeZone) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: isValidTimeZone(timeZone) ? timeZone : DEFAULT_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const parts = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== "literal") parts[part.type] = part.value;
  }
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour === "24" ? "0" : parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

// Convert a wall-clock date/time in the calendar account's timezone into a UTC ISO instant.
function zonedLocalToUtcIso(dateStr, timeStr, timeZone = DEFAULT_TIME_ZONE) {
  const dateMatch = String(dateStr || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!dateMatch) return new Date().toISOString();
  const timeMatch = String(timeStr || "").match(/^(\d{1,2}):(\d{2})/);
  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = timeMatch ? Number(timeMatch[1]) : 0;
  const minute = timeMatch ? Number(timeMatch[2]) : 0;
  const zone = isValidTimeZone(timeZone) ? timeZone : DEFAULT_TIME_ZONE;
  const targetUtc = Date.UTC(year, month - 1, day, hour, minute, 0);
  let ts = targetUtc;
  for (let i = 0; i < 3; i += 1) {
    const parts = getZonedParts(new Date(ts), zone);
    const renderedAsUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
    const offset = renderedAsUtc - ts;
    const next = targetUtc - offset;
    if (next === ts) break;
    ts = next;
  }
  return new Date(ts).toISOString();
}

function timeFromValue(value) {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (/^\d{2}:\d{2}/.test(trimmed)) return trimmed.slice(0, 5);
  const match = trimmed.match(/[T ](\d{2}:\d{2})/);
  return match ? match[1] : "";
}

function dateFromValue(value) {
  if (typeof value !== "string") return "";
  const match = value.trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : "";
}

function parseRemoteDateTime(raw, timeZone = DEFAULT_TIME_ZONE) {
  if (raw === null || raw === undefined) return { date: "", time: "" };
  if (typeof raw === "number") {
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime())) {
      const parts = getZonedParts(d, timeZone);
      return {
        date: `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`,
        time: `${pad2(parts.hour)}:${pad2(parts.minute)}`,
      };
    }
    return { date: "", time: "" };
  }
  const str = String(raw).trim();
  if (!str) return { date: "", time: "" };
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return { date: str, time: "" };
  const hasZone = /(Z|[+-]\d{2}:?\d{2})$/i.test(str);
  if (hasZone) {
    const d = new Date(str);
    if (!Number.isNaN(d.getTime())) {
      const parts = getZonedParts(d, timeZone);
      return {
        date: `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`,
        time: `${pad2(parts.hour)}:${pad2(parts.minute)}`,
      };
    }
  }
  return { date: dateFromValue(str), time: timeFromValue(str) };
}

function normalizeRemoteEvent(ev, fallbackTimeZone = DEFAULT_TIME_ZONE) {
  if (!ev || typeof ev !== "object") return null;
  const zone = isValidTimeZone(ev.timezone)
    ? ev.timezone
    : isValidTimeZone(fallbackTimeZone)
      ? fallbackTimeZone
      : DEFAULT_TIME_ZONE;
  const allDay = Boolean(ev.all_day ?? ev.allDay);
  const startRaw =
    ev.start_at ?? ev.startAt ?? ev.starts_at ?? ev.startsAt ?? ev.start ??
    ev.start_time ?? ev.startTime ?? ev.date ?? ev.event_date ?? ev.start_date ?? "";
  const endRaw =
    ev.end_at ?? ev.endAt ?? ev.ends_at ?? ev.endsAt ?? ev.end ??
    ev.end_time ?? ev.endTime ?? ev.end_date ?? "";
  const startStr = typeof startRaw === "string" ? startRaw.trim() : "";
  const endStr = typeof endRaw === "string" ? endRaw.trim() : "";

  const parsedStart = parseRemoteDateTime(startRaw, zone);
  const parsedEnd = parseRemoteDateTime(endRaw, zone);
  const date =
    (allDay ? dateFromValue(startStr) : parsedStart.date) ||
    dateFromValue(startStr) ||
    dateFromValue(ev.date) ||
    dateFromValue(ev.event_date) ||
    dateFromValue(ev.start_date) ||
    new Date().toISOString().slice(0, 10);

  const explicitStart = timeFromValue(ev.startTime ?? ev.start_time ?? "");
  const explicitEnd = timeFromValue(ev.endTime ?? ev.end_time ?? "");
  const startTime = allDay ? "" : explicitStart || parsedStart.time;
  const endTime = allDay ? "" : explicitEnd || parsedEnd.time;

  const rawId = ev.externalId ?? ev.event_id ?? ev.occurrence_id ?? ev.id ?? ev._id ?? "";
  const externalId = rawId ? String(rawId).trim().replace(/^innet_/, "") : "";
  const categoryRaw = ev.category_name ?? ev.category ?? ev.type ?? ev.event_type ?? "";
  const category = typeof categoryRaw === "string" && categoryRaw.trim() ? categoryRaw.trim() : "General";
  return {
    id: externalId ? `innet_${externalId}` : `innet_${Date.now().toString(36)}`,
    externalId,
    title: pickString(ev.title, ev.name, ev.summary) || "Calendar Event",
    date,
    startTime,
    endTime,
    description: pickString(ev.description, ev.notes, ev.details),
    category,
    source: "in-net-calendar",
    syncStatus: "synced",
    updatedAt: pickString(ev.updatedAt, ev.updated_at, ev.created_at) || new Date().toISOString(),
  };
}

function extractEventList(data) {
  if (Array.isArray(data)) return data;
  if (!data || typeof data !== "object") return [];
  for (const key of ["events", "items", "results", "data", "calendar"]) {
    const value = data[key];
    if (Array.isArray(value)) return value;
    if (value && typeof value === "object") {
      const nested = extractEventList(value);
      if (nested.length) return nested;
    }
  }
  return [];
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function loginSupabase(cfg, email, password) {
  if (!password) {
    return {
      ok: false,
      requiresAuth: true,
      token: "",
      message:
        "Enter the In-Net Calendar password or configure IN_NET_CALENDAR_API_KEY on the server; portfolio-synced calendar storage remains active.",
    };
  }
  if (!cfg.anonKey) {
    return {
      ok: false,
      requiresAuth: true,
      token: "",
      message: "In-Net Calendar Supabase anon key is not configured on the server; using portfolio-synced local storage.",
    };
  }
  try {
    const res = await fetchWithTimeout(`${cfg.supabaseUrl}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: {
        apikey: cfg.anonKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.access_token) {
      return {
        ok: true,
        requiresAuth: false,
        token: data.access_token,
        refreshToken: data.refresh_token || "",
        message: "Connected to In-Net Calendar.",
      };
    }
    const rawMessage = data?.error_description || data?.msg || data?.message || "";
    const code = data?.error_code || data?.error || "";
    if (code === "invalid_credentials" || /invalid login credentials/i.test(rawMessage)) {
      return {
        ok: false,
        requiresAuth: true,
        token: "",
        message:
          "In-Net Calendar rejected the email/password (this account uses Google sign-in). Configure IN_NET_CALENDAR_API_KEY on the server or sign in with Google.",
      };
    }
    return {
      ok: false,
      requiresAuth: true,
      token: "",
      message: rawMessage || "In-Net Calendar sign-in could not be verified.",
    };
  } catch {
    return {
      ok: false,
      requiresAuth: true,
      token: "",
      message: "Could not reach In-Net Calendar authentication service.",
    };
  }
}

function monthWindow(month) {
  const match = String(month || "").match(/^(\d{4})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const dayMs = 24 * 60 * 60 * 1000;
  // Pad the UTC window by a day on both sides so timezone edges are never dropped.
  const start = new Date(Date.UTC(year, monthIndex, 1) - dayMs);
  const end = new Date(Date.UTC(year, monthIndex + 1, 1) + dayMs);
  return { start: start.toISOString(), end: end.toISOString() };
}

function isScopedApiKey(token) {
  return /^innet_/i.test(String(token || "").trim());
}

function authModeForToken(token) {
  return isScopedApiKey(token) ? "api-key" : "session";
}

async function fetchRemoteEvents(cfg, token, month) {
  if (!token) return { ok: false, events: [] };
  const range = monthWindow(month);

  if (isScopedApiKey(token)) {
    try {
      const params = new URLSearchParams();
      if (range) {
        params.set("start", range.start);
        params.set("end", range.end);
      } else {
        // The v1 endpoint defaults to a narrow window when no range is given,
        // which would hide events outside it (and look remotely deleted).
        params.set("start", "2000-01-01T00:00:00.000Z");
        params.set("end", "2100-01-01T00:00:00.000Z");
      }
      const qs = `?${params.toString()}`;
      const res = await fetchWithTimeout(`${cfg.url}/api/v1/events${qs}`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
        },
      });
      if (!res.ok) return { ok: false, events: [], status: res.status };
      const data = await res.json().catch(() => null);
      const rawList = extractEventList(data);
      return {
        ok: true,
        events: rawList.map((ev) => normalizeRemoteEvent(ev, cfg.timeZone)).filter(Boolean),
      };
    } catch {
      return { ok: false, events: [] };
    }
  }

  // Supabase session token: match the live web client's range_start/range_end params.
  const params = new URLSearchParams();
  if (range) {
    params.set("range_start", range.start);
    params.set("range_end", range.end);
  } else {
    params.set("range_start", "2000-01-01T00:00:00.000Z");
    params.set("range_end", "2100-01-01T00:00:00.000Z");
  }
  const qs = `?${params.toString()}`;

  for (const path of ["/api/events", "/api/calendar"]) {
    try {
      const res = await fetchWithTimeout(`${cfg.url}${path}${qs}`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
        },
      });
      if (!res.ok) continue;
      const data = await res.json().catch(() => null);
      const rawList = extractEventList(data);
      return {
        ok: true,
        events: rawList.map((ev) => normalizeRemoteEvent(ev, cfg.timeZone)).filter(Boolean),
      };
    } catch {
      /* try the next endpoint */
    }
  }

  if (cfg.anonKey) {
    try {
      const res = await fetchWithTimeout(`${cfg.supabaseUrl}/rest/v1/events?select=*`, {
        method: "GET",
        headers: {
          apikey: cfg.anonKey,
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
        },
      });
      if (res.ok) {
        const data = await res.json().catch(() => null);
        const rawList = extractEventList(data);
        return {
          ok: true,
          events: rawList.map((ev) => normalizeRemoteEvent(ev, cfg.timeZone)).filter(Boolean),
        };
      }
    } catch {
      /* ignore */
    }
  }

  return { ok: false, events: [] };
}

function toUpstreamPayload(event, cfg = {}) {
  const ev = event && typeof event === "object" ? event : {};
  const timeZone = isValidTimeZone(cfg.timeZone) ? cfg.timeZone : DEFAULT_TIME_ZONE;
  const date = String(ev.date || new Date().toISOString().slice(0, 10)).trim().slice(0, 10);
  const startTime = String(ev.startTime || ev.start_time || "").trim().slice(0, 5);
  const endTime = String(ev.endTime || ev.end_time || "").trim().slice(0, 5);
  const allDay = !startTime && !endTime;
  const startAt = zonedLocalToUtcIso(date, startTime || "00:00", timeZone);
  let endAt = "";
  if (endTime) {
    endAt = zonedLocalToUtcIso(date, endTime, timeZone);
  } else if (startTime) {
    endAt = new Date(Date.parse(startAt) + 60 * 60 * 1000).toISOString();
  } else {
    const next = new Date(
      Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)) + 1)
    );
    endAt = zonedLocalToUtcIso(next.toISOString().slice(0, 10), "00:00", timeZone);
  }
  if (!allDay && Date.parse(endAt) <= Date.parse(startAt)) {
    endAt = new Date(Date.parse(startAt) + 60 * 60 * 1000).toISOString();
  }
  const title = pickString(ev.title) || "Untitled Event";
  const description = typeof ev.description === "string" ? ev.description.trim() : "";
  const base = {
    title,
    description,
    start_at: startAt,
    end_at: endAt,
    all_day: allDay,
    notes: description,
    timezone: timeZone,
  };
  return {
    v1: base,
    web: {
      ...base,
      location: null,
      category_id: null,
      color: null,
      rrule: null,
    },
  };
}

function extractUpstreamEvent(json, timeZone = DEFAULT_TIME_ZONE) {
  if (!json || typeof json !== "object") return null;
  const candidate = json.event || json.data?.event || json.data || json;
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) return null;
  const hasEventFields = Boolean(
    candidate.id || candidate.event_id || candidate._id || candidate.title || candidate.name || candidate.summary
  );
  return hasEventFields ? normalizeRemoteEvent(candidate, timeZone) : null;
}

function collectTokenCandidates(cfg, providedToken) {
  const list = [];
  const add = (token) => {
    const value = String(token || "").trim();
    if (value && !list.includes(value)) list.push(value);
  };
  add(providedToken);
  add(cfg.apiKey);
  return list;
}

async function getPasswordToken(cfg) {
  if (!cfg.anonKey || !cfg.accountPassword) return "";
  const authRes = await loginSupabase(cfg, cfg.accountEmail, cfg.accountPassword);
  return authRes.ok ? authRes.token : "";
}

async function findRemoteEvents(cfg, providedToken, month) {
  const candidates = collectTokenCandidates(cfg, providedToken);
  for (const token of candidates) {
    const remote = await fetchRemoteEvents(cfg, token, month);
    if (remote.ok) return { ...remote, token };
  }
  const passwordToken = await getPasswordToken(cfg);
  if (passwordToken) {
    const remote = await fetchRemoteEvents(cfg, passwordToken, month);
    if (remote.ok) return { ...remote, token: passwordToken };
  }
  return { ok: false, events: [], token: "" };
}

function buildMutationEvent(normalized, evInput) {
  if (!normalized) return evInput;
  return {
    ...normalized,
    title: normalized.title || pickString(evInput?.title) || "Calendar Event",
    description: normalized.description || pickString(evInput?.description),
    category: pickString(evInput?.category) || normalized.category,
  };
}

async function pushRemoteMutation(cfg, providedToken, action, rawTargetId, evInput) {
  const targetId = String(rawTargetId || "").replace(/^innet_/, "");
  const payloads = toUpstreamPayload(evInput, cfg);
  const tokens = collectTokenCandidates(cfg, providedToken);
  let lastError = "";

  const runWithToken = async (token) => {
    const apiKeyMode = isScopedApiKey(token);
    const base = apiKeyMode ? `${cfg.url}/api/v1/events` : `${cfg.url}/api/events`;
    const headers = {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    };
    const body = JSON.stringify(apiKeyMode ? payloads.v1 : payloads.web);

    const doRequest = async (method, url, includeBody) => {
      try {
        const upstreamRes = await fetchWithTimeout(url, {
          method,
          headers,
          body: includeBody ? body : undefined,
        });
        if (upstreamRes.ok) {
          const upstreamJson = await upstreamRes.json().catch(() => null);
          return { ok: true, json: upstreamJson };
        }
        const errJson = await upstreamRes.json().catch(() => null);
        return {
          ok: false,
          status: upstreamRes.status,
          error: pickString(errJson?.error, errJson?.message, errJson?.error_description) || `In-Net Calendar returned HTTP ${upstreamRes.status}.`,
        };
      } catch {
        return { ok: false, status: 0, error: "Could not reach In-Net Calendar." };
      }
    };

    if (action === "delete") {
      if (!targetId || /^cal_/i.test(targetId)) return { ok: true, action: "delete", json: null };
      const res = await doRequest("DELETE", `${base}/${encodeURIComponent(targetId)}`, false);
      if (res.ok) return { ok: true, action: "delete", json: res.json };
      if (res.status === 404) return { ok: true, action: "delete", json: null };
      lastError = res.error;
      return null;
    }

    if (action === "update") {
      const canPatch = Boolean(targetId) && !/^cal_/i.test(targetId);
      if (canPatch) {
        const res = await doRequest("PATCH", `${base}/${encodeURIComponent(targetId)}`, true);
        if (res.ok) return { ok: true, action: "update", json: res.json };
        if (res.status !== 404) {
          lastError = res.error;
          return null;
        }
      }
      // Remote copy does not exist yet (or was removed remotely); create it instead.
    }

    const createRes = await doRequest("POST", base, true);
    if (createRes.ok) return { ok: true, action: "create", json: createRes.json };
    lastError = createRes.error;
    return null;
  };

  for (const token of tokens) {
    const result = await runWithToken(token);
    if (result?.ok) {
      return {
        ok: true,
        action: result.action,
        token,
        event: buildMutationEvent(extractUpstreamEvent(result.json, cfg.timeZone), evInput),
      };
    }
  }

  if (cfg.anonKey && cfg.accountPassword) {
    const passwordToken = await getPasswordToken(cfg);
    if (passwordToken && !tokens.includes(passwordToken)) {
      const result = await runWithToken(passwordToken);
      if (result?.ok) {
        return {
          ok: true,
          action: result.action,
          token: passwordToken,
          event: buildMutationEvent(extractUpstreamEvent(result.json, cfg.timeZone), evInput),
        };
      }
    }
  }

  return { ok: false, event: null, error: lastError || "Remote sync is unavailable." };
}

export default async function handler(req, res) {
  const method = String(req.method || "GET").toUpperCase();
  if (method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }

  const cfg = getEnvConfig(process.env);

  if (method === "GET") {
    const month = getQueryMonth(req);
    const providedToken = extractBearerToken(req, null);
    const remote = await findRemoteEvents(cfg, providedToken, month);

    if (remote.ok && remote.token) {
      return sendJson(res, 200, {
        ok: true,
        connected: true,
        requiresAuth: false,
        syncedRemote: true,
        authMode: authModeForToken(remote.token),
        accountEmail: cfg.accountEmail,
        loginUrl: cfg.loginUrl,
        events: remote.events,
      });
    }

    return sendJson(res, 200, {
      ok: true,
      connected: false,
      requiresAuth: true,
      accountEmail: cfg.accountEmail,
      loginUrl: cfg.loginUrl,
      events: [],
    });
  }

  if (method === "POST") {
    const body = await readJsonBody(req);

    // Every POST action (login/connect, sync, create, update, delete) is privileged:
    // only an authenticated portfolio admin may invoke it. Public visitors use GET only.
    const admin = await verifyPortfolioAdmin(cfg, extractAdminToken(req, body));
    if (!admin.ok) {
      return sendJson(res, 403, {
        ok: false,
        connected: false,
        syncedRemote: false,
        requiresAuth: true,
        adminRequired: true,
        accountEmail: cfg.accountEmail,
        loginUrl: cfg.loginUrl,
        event: null,
        events: [],
        error: "Admin authentication is required to connect, sync, create, update, or delete In-Net Calendar events.",
      });
    }

    const action = String(body?.action || "sync").toLowerCase();
    const providedToken = extractBearerToken(req, body);

    if (action === "login") {
      const email = String(body?.email || cfg.accountEmail).trim() || cfg.accountEmail;
      const password = String(body?.password || cfg.accountPassword || "");

      if (password) {
        const authRes = await loginSupabase(cfg, email, password);
        if (authRes.ok) {
          return sendJson(res, 200, {
            ok: true,
            connected: true,
            requiresAuth: false,
            authMode: "session",
            token: authRes.token || "",
            accountEmail: email,
            loginUrl: cfg.loginUrl,
            message: authRes.message,
          });
        }
        if (!cfg.apiKey) {
          return sendJson(res, 200, {
            ok: false,
            connected: false,
            requiresAuth: true,
            token: "",
            accountEmail: email,
            loginUrl: cfg.loginUrl,
            message: authRes.message,
          });
        }
      }

      if (cfg.apiKey) {
        const remote = await fetchRemoteEvents(cfg, cfg.apiKey, "");
        if (remote.ok) {
          return sendJson(res, 200, {
            ok: true,
            connected: true,
            requiresAuth: false,
            authMode: "api-key",
            token: "",
            accountEmail: cfg.accountEmail,
            loginUrl: cfg.loginUrl,
            message: "Connected to In-Net Calendar with the server API key.",
          });
        }
      }

      return sendJson(res, 200, {
        ok: false,
        connected: false,
        requiresAuth: true,
        token: "",
        accountEmail: email,
        loginUrl: cfg.loginUrl,
        message:
          "In-Net Calendar rejected the supplied credentials (this account uses Google sign-in). Configure IN_NET_CALENDAR_API_KEY on the server for live sync; portfolio-synced storage remains active.",
      });
    }

    if (action === "sync") {
      const month = String(body?.month || "").trim();
      const remote = await findRemoteEvents(cfg, providedToken, month);
      if (remote.ok && remote.token) {
        return sendJson(res, 200, {
          ok: true,
          connected: true,
          syncedRemote: true,
          requiresAuth: false,
          authMode: authModeForToken(remote.token),
          accountEmail: cfg.accountEmail,
          loginUrl: cfg.loginUrl,
          events: remote.events,
        });
      }
      return sendJson(res, 200, {
        ok: true,
        connected: false,
        syncedRemote: false,
        requiresAuth: true,
        accountEmail: cfg.accountEmail,
        loginUrl: cfg.loginUrl,
        events: [],
      });
    }

    if (action === "create" || action === "update" || action === "delete") {
      const evInput = body?.event || null;
      const targetId = String(body?.eventId || evInput?.externalId || evInput?.id || "");
      const result = await pushRemoteMutation(cfg, providedToken, action, targetId, evInput);

      if (result.ok) {
        return sendJson(res, 200, {
          ok: true,
          connected: true,
          syncedRemote: true,
          requiresAuth: false,
          authMode: authModeForToken(result.token),
          accountEmail: cfg.accountEmail,
          loginUrl: cfg.loginUrl,
          event: result.event || evInput,
          events: [],
        });
      }

      return sendJson(res, 200, {
        ok: false,
        connected: Boolean(cfg.apiKey),
        syncedRemote: false,
        requiresAuth: !cfg.apiKey,
        accountEmail: cfg.accountEmail,
        loginUrl: cfg.loginUrl,
        event: evInput,
        events: [],
        error: result.error || "",
      });
    }

    const hasAuth = Boolean(providedToken || cfg.apiKey);
    return sendJson(res, 200, {
      ok: true,
      connected: hasAuth,
      syncedRemote: false,
      requiresAuth: !hasAuth,
      accountEmail: cfg.accountEmail,
      loginUrl: cfg.loginUrl,
      events: [],
    });
  }

  return sendJson(res, 200, {
    ok: false,
    connected: false,
    requiresAuth: true,
    accountEmail: cfg.accountEmail,
    loginUrl: cfg.loginUrl,
    events: [],
  });
}
