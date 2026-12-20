const DEFAULT_CALENDAR_URL = "https://in-net-calendar.vercel.app";
const DEFAULT_SUPABASE_URL = "https://ulaieofxhgqsdfnrytmh.supabase.co";
const DEFAULT_ACCOUNT_EMAIL = "manoharorignal@gmail.com";

function getEnvConfig(envSource = process.env) {
  const env = envSource || {};
  const url = String(env.IN_NET_CALENDAR_URL || DEFAULT_CALENDAR_URL).replace(/\/+$/, "");
  const supabaseUrl = String(env.IN_NET_CALENDAR_SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/+$/, "");
  const anonKey = String(env.IN_NET_CALENDAR_ANON_KEY || "").trim();
  const accountEmail = String(env.IN_NET_CALENDAR_EMAIL || DEFAULT_ACCOUNT_EMAIL).trim() || DEFAULT_ACCOUNT_EMAIL;
  const accountPassword = String(env.IN_NET_CALENDAR_PASSWORD || "").trim();
  return {
    url,
    loginUrl: `${url}/login`,
    supabaseUrl,
    anonKey,
    accountEmail,
    accountPassword,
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

function normalizeRemoteEvent(ev) {
  if (!ev || typeof ev !== "object") return null;
  const rawDate = ev.date || ev.event_date || ev.start_date || ev.start || "";
  const date =
    typeof rawDate === "string" && /^\d{4}-\d{2}-\d{2}/.test(rawDate.trim())
      ? rawDate.trim().slice(0, 10)
      : new Date().toISOString().slice(0, 10);
  const rawId = ev.externalId ?? ev.id ?? ev.event_id ?? "";
  const externalId = rawId ? String(rawId) : "";
  return {
    id: externalId ? `innet_${externalId}` : `innet_${Date.now().toString(36)}`,
    externalId,
    title: String(ev.title || ev.name || ev.summary || "Calendar Event").trim(),
    date,
    startTime: String(ev.startTime || ev.start_time || "").slice(0, 16),
    endTime: String(ev.endTime || ev.end_time || "").slice(0, 16),
    description: String(ev.description || ev.notes || "").trim(),
    category: String(ev.category || ev.type || "General").trim() || "General",
    source: "in-net-calendar",
    syncStatus: "synced",
    updatedAt: ev.updatedAt || ev.updated_at || ev.created_at || new Date().toISOString(),
  };
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 6000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function loginSupabase(cfg, email, password) {
  if (!cfg.anonKey || !password) {
    return {
      ok: false,
      requiresAuth: true,
      token: "",
      message: "In-Net Calendar password or Supabase anon key is not configured on the server; using portfolio-synced local storage.",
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
        message: "Connected to In-Net Calendar.",
      };
    }
    return {
      ok: false,
      requiresAuth: true,
      token: "",
      message: data?.error_description || data?.msg || "In-Net Calendar sign-in could not be verified.",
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

async function fetchRemoteEvents(cfg, token, month) {
  if (!token) return { ok: false, events: [] };
  const qs = month ? `?month=${encodeURIComponent(month)}` : "";
  try {
    const res = await fetchWithTimeout(`${cfg.url}/api/events${qs}`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
    });
    if (res.ok) {
      const data = await res.json().catch(() => null);
      const rawList = Array.isArray(data) ? data : Array.isArray(data?.events) ? data.events : [];
      return {
        ok: true,
        events: rawList.map(normalizeRemoteEvent).filter(Boolean),
      };
    }
  } catch {
    /* fallback below */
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
        const rawList = Array.isArray(data) ? data : [];
        return {
          ok: true,
          events: rawList.map(normalizeRemoteEvent).filter(Boolean),
        };
      }
    } catch {
      /* ignore */
    }
  }

  return { ok: false, events: [] };
}

function toUpstreamPayload(event) {
  const ev = event && typeof event === "object" ? event : {};
  return {
    title: String(ev.title || "Untitled Event").trim(),
    date: String(ev.date || new Date().toISOString().slice(0, 10)).slice(0, 10),
    startTime: String(ev.startTime || ""),
    endTime: String(ev.endTime || ""),
    start_time: String(ev.startTime || ""),
    end_time: String(ev.endTime || ""),
    description: String(ev.description || ""),
    category: String(ev.category || "General"),
  };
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
    let token = extractBearerToken(req, null);
    if (!token && cfg.anonKey && cfg.accountPassword) {
      const authRes = await loginSupabase(cfg, cfg.accountEmail, cfg.accountPassword);
      if (authRes.ok) token = authRes.token;
    }

    if (token) {
      const remote = await fetchRemoteEvents(cfg, token, month);
      if (remote.ok) {
        return sendJson(res, 200, {
          ok: true,
          connected: true,
          requiresAuth: false,
          accountEmail: cfg.accountEmail,
          loginUrl: cfg.loginUrl,
          events: remote.events,
        });
      }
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
    const action = String(body?.action || "sync").toLowerCase();
    let token = extractBearerToken(req, body);

    if (action === "login") {
      const email = String(body?.email || cfg.accountEmail).trim() || cfg.accountEmail;
      const password = String(body?.password || cfg.accountPassword || "");
      const authRes = await loginSupabase(cfg, email, password);
      return sendJson(res, 200, {
        ok: authRes.ok,
        connected: authRes.ok,
        requiresAuth: !authRes.ok,
        token: authRes.token || "",
        accountEmail: email,
        loginUrl: cfg.loginUrl,
        message: authRes.message,
      });
    }

    if (!token && cfg.anonKey && cfg.accountPassword) {
      const authRes = await loginSupabase(cfg, cfg.accountEmail, cfg.accountPassword);
      if (authRes.ok) token = authRes.token;
    }

    if (action === "sync") {
      const month = String(body?.month || "").trim();
      if (token) {
        const remote = await fetchRemoteEvents(cfg, token, month);
        if (remote.ok) {
          return sendJson(res, 200, {
            ok: true,
            connected: true,
            syncedRemote: true,
            requiresAuth: false,
            accountEmail: cfg.accountEmail,
            loginUrl: cfg.loginUrl,
            events: remote.events,
          });
        }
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
      const targetId = String(body?.eventId || evInput?.externalId || evInput?.id || "").replace(/^innet_/, "");

      if (token) {
        try {
          const endpoint =
            action === "create"
              ? `${cfg.url}/api/events`
              : `${cfg.url}/api/events/${encodeURIComponent(targetId)}`;
          const upstreamMethod = action === "create" ? "POST" : action === "update" ? "PATCH" : "DELETE";
          const upstreamRes = await fetchWithTimeout(endpoint, {
            method: upstreamMethod,
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
              Accept: "application/json",
            },
            body: action === "delete" ? undefined : JSON.stringify(toUpstreamPayload(evInput)),
          });

          if (upstreamRes.ok) {
            const upstreamJson = await upstreamRes.json().catch(() => null);
            const normalized = upstreamJson ? normalizeRemoteEvent(upstreamJson?.event || upstreamJson) : null;
            return sendJson(res, 200, {
              ok: true,
              connected: true,
              syncedRemote: true,
              requiresAuth: false,
              accountEmail: cfg.accountEmail,
              loginUrl: cfg.loginUrl,
              event: normalized || evInput,
              events: [],
            });
          }
        } catch {
          /* fall through to graceful local persistence response */
        }
      }

      return sendJson(res, 200, {
        ok: true,
        connected: Boolean(token),
        syncedRemote: false,
        requiresAuth: !token,
        accountEmail: cfg.accountEmail,
        loginUrl: cfg.loginUrl,
        event: evInput,
        events: [],
      });
    }

    return sendJson(res, 200, {
      ok: true,
      connected: Boolean(token),
      syncedRemote: false,
      requiresAuth: !token,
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
