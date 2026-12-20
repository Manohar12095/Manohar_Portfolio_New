import { uploadToCloudStorage } from "./cloudStorage";
import { safeUrl } from "./url";

const STORAGE_KEY = "portfolio.daily_logs.v1";
export const DAILY_LOGS_UPDATED_EVENT = "portfolio:dailylogs-updated";

function makeId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `log_${crypto.randomUUID()}`;
  }
  return `log_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function toStringList(value) {
  if (Array.isArray(value)) {
    return value
      .map((item) => (typeof item === "string" ? item.trim() : String(item ?? "").trim()))
      .filter(Boolean);
  }
  if (typeof value === "string") {
    return value
      .split(/\r?\n/)
      .map((line) => line.replace(/^[-*•]\s*/, "").trim())
      .filter(Boolean);
  }
  return [];
}

function normalizeMediaList(list, fallbackKind) {
  if (!Array.isArray(list)) return [];
  return list
    .map((item) => {
      if (typeof item === "string") {
        const url = safeUrl(item);
        return url ? { url, name: fallbackKind === "video" ? "Video" : "Image", path: "" } : null;
      }
      if (!item || typeof item !== "object") return null;
      const url = safeUrl(item.url || "");
      if (!url) return null;
      return {
        url,
        name: String(item.name || (fallbackKind === "video" ? "Video" : "Image")),
        ...(item.path ? { path: String(item.path) } : {}),
      };
    })
    .filter(Boolean);
}

export function normalizeDailyLogEntry(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const nowIso = new Date().toISOString();
  const todayStr = nowIso.slice(0, 10);
  const dateStr = typeof src.date === "string" && /^\d{4}-\d{2}-\d{2}/.test(src.date.trim())
    ? src.date.trim().slice(0, 10)
    : todayStr;

  const docUrl = safeUrl(src.documentUrl || "");
  const docLabel = typeof src.documentLabel === "string" && src.documentLabel.trim()
    ? src.documentLabel.trim()
    : "Visit Document";

  return {
    id: typeof src.id === "string" && src.id.trim() ? src.id.trim() : makeId(),
    date: dateStr,
    title: typeof src.title === "string" ? src.title.trim() : "",
    details: typeof src.details === "string" ? src.details.trim() : "",
    works: toStringList(src.works),
    achievements: toStringList(src.achievements),
    documentUrl: docUrl,
    documentLabel: docLabel,
    images: normalizeMediaList(src.images, "image"),
    videos: normalizeMediaList(src.videos, "video"),
    calendarEventId: typeof src.calendarEventId === "string" ? src.calendarEventId.trim() : "",
    createdAt: typeof src.createdAt === "string" && src.createdAt ? src.createdAt : nowIso,
    updatedAt: typeof src.updatedAt === "string" && src.updatedAt ? src.updatedAt : nowIso,
  };
}

function readMirror() {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.items) ? parsed.items : null;
    return list ? list.map(normalizeDailyLogEntry) : null;
  } catch {
    return null;
  }
}

function writeMirror(items) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    /* ignore storage quota/privacy mode errors */
  }
}

function dispatchDailyLogsUpdated(items) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(DAILY_LOGS_UPDATED_EVENT, { detail: { items } }));
}

function mergeLogLists(contentItems, mirrorItems) {
  const byId = new Map();
  for (const raw of contentItems) {
    const item = normalizeDailyLogEntry(raw);
    byId.set(item.id, item);
  }
  for (const raw of mirrorItems) {
    const item = normalizeDailyLogEntry(raw);
    const existing = byId.get(item.id);
    if (!existing) {
      byId.set(item.id, item);
    } else {
      const existingTs = Date.parse(existing.updatedAt || existing.createdAt || "") || 0;
      const itemTs = Date.parse(item.updatedAt || item.createdAt || "") || 0;
      if (itemTs >= existingTs) {
        byId.set(item.id, item);
      }
    }
  }
  return Array.from(byId.values());
}

/**
 * Loads daily logs from provided ContentContext document and localStorage mirror.
 */
export function loadDailyLogs(content) {
  const contentItems = Array.isArray(content?.dailyLogs?.items)
    ? content.dailyLogs.items.map(normalizeDailyLogEntry)
    : [];
  const mirrorItems = readMirror();

  if (mirrorItems === null) {
    return sortAndFilterDailyLogs(contentItems);
  }
  if (!contentItems.length) {
    return sortAndFilterDailyLogs(mirrorItems);
  }
  return sortAndFilterDailyLogs(mergeLogLists(contentItems, mirrorItems));
}

/**
 * Creates or updates a daily log entry, syncing to ContentContext and localStorage mirror.
 */
export async function saveDailyLog(entry, contentCtx) {
  const nowIso = new Date().toISOString();
  const current = loadDailyLogs(contentCtx?.content);
  const existing = entry?.id ? current.find((item) => item.id === entry.id) : null;

  const normalized = normalizeDailyLogEntry({
    ...entry,
    id: existing?.id || entry?.id || makeId(),
    createdAt: existing?.createdAt || entry?.createdAt || nowIso,
    updatedAt: nowIso,
  });

  const nextItems = existing
    ? current.map((item) => (item.id === normalized.id ? normalized : item))
    : [normalized, ...current];

  const sorted = sortAndFilterDailyLogs(nextItems);
  writeMirror(sorted);

  if (typeof contentCtx?.saveDailyLogsImmediate === "function") {
    await contentCtx.saveDailyLogsImmediate({ items: sorted });
  }

  dispatchDailyLogsUpdated(sorted);
  return sorted;
}

/**
 * Deletes a daily log entry by ID, syncing to ContentContext and localStorage mirror.
 */
export async function deleteDailyLog(id, contentCtx) {
  if (!id) return loadDailyLogs(contentCtx?.content);
  const current = loadDailyLogs(contentCtx?.content);
  const nextItems = current.filter((item) => item.id !== id);

  writeMirror(nextItems);

  if (typeof contentCtx?.saveDailyLogsImmediate === "function") {
    await contentCtx.saveDailyLogsImmediate({ items: nextItems });
  }

  dispatchDailyLogsUpdated(nextItems);
  return nextItems;
}

/**
 * Sorts and filters daily log items by date/recency, search query, specific date, and category filter.
 */
export function sortAndFilterDailyLogs(items, options = {}) {
  const {
    sortBy = "date-desc",
    search = "",
    date = "",
    filter = "all",
  } = options || {};

  const list = Array.isArray(items) ? items.map(normalizeDailyLogEntry) : [];
  const query = String(search || "").trim().toLowerCase();
  const dateFilter = String(date || "").trim().slice(0, 10);
  const mode = String(filter || "all").toLowerCase();

  const filtered = list.filter((item) => {
    if (dateFilter && item.date !== dateFilter) return false;

    if (mode === "achievements" || mode === "with-achievements") {
      if (!item.achievements.length) return false;
    } else if (mode === "media" || mode === "with-media") {
      if (!item.images.length && !item.videos.length) return false;
    } else if (mode === "document" || mode === "with-document") {
      if (!safeUrl(item.documentUrl)) return false;
    }

    if (query) {
      const haystack = [
        item.date,
        item.title,
        item.details,
        item.works.join(" "),
        item.achievements.join(" "),
        item.documentLabel,
        item.documentUrl,
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }

    return true;
  });

  filtered.sort((a, b) => {
    if (sortBy === "date-asc") {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return (Date.parse(a.createdAt) || 0) - (Date.parse(b.createdAt) || 0);
    }
    if (sortBy === "updated-desc") {
      const aTs = Date.parse(a.updatedAt || a.createdAt || a.date) || 0;
      const bTs = Date.parse(b.updatedAt || b.createdAt || b.date) || 0;
      if (bTs !== aTs) return bTs - aTs;
      return b.date.localeCompare(a.date);
    }
    // Default: "date-desc"
    if (b.date !== a.date) return b.date.localeCompare(a.date);
    return (Date.parse(b.updatedAt || b.createdAt) || 0) - (Date.parse(a.updatedAt || a.createdAt) || 0);
  });

  return filtered;
}

/**
 * Uploads an image or video file for a daily log entry to Supabase Storage ("portfolio-media" / "daily-logs").
 */
export async function uploadDailyLogMedia(file, kind = "image") {
  if (!file) throw new Error("No media file provided.");
  const uploaded = await uploadToCloudStorage(file, "daily-logs");
  const resolvedKind =
    kind === "video" || uploaded.kind === "video" || file.type?.startsWith("video/")
      ? "video"
      : "image";
  return {
    url: uploaded.url,
    name: uploaded.name || file.name || (resolvedKind === "video" ? "Video" : "Image"),
    path: uploaded.path || "",
    kind: resolvedKind,
  };
}
