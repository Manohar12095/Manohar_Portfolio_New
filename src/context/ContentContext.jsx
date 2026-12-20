import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { defaultContent } from "../data/content";
import { PRESET_THEMES, DEFAULT_THEME_ID, applyTheme, sanitizeTheme } from "../data/themes";
import { getAdapter } from "../data/store";
import { coerce, isObj, setIn } from "../lib/shape";

/* The one place that holds the site's content and theme.
   - `doc`   is the working copy (what the site shows right now, including unsaved admin edits)
   - `saved` is the last copy written to the storage adapter
   `dirty` is true when they differ. */

const Ctx = createContext(null);
const LOCAL_OVERRIDE_KEY = "portfolio.local_override.v1";
const CONTENT_UPDATED_EVENT = "portfolio:content-updated";

function readLocalOverride() {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_OVERRIDE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return isObj(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeLocalOverride(payload) {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(LOCAL_OVERRIDE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

function clearLocalOverride() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(LOCAL_OVERRIDE_KEY);
  } catch {
    /* ignore */
  }
}

function mergeRemoteAndOverride(remoteDoc) {
  const override = readLocalOverride();
  if (!override) return remoteDoc;
  if (!remoteDoc) return override;
  const remoteTs = Date.parse(remoteDoc.updatedAt || "") || 0;
  const localTs = Date.parse(override.updatedAt || "") || 0;
  if (localTs >= remoteTs) {
    return {
      ...remoteDoc,
      ...override,
      content: {
        ...(isObj(remoteDoc.content) ? remoteDoc.content : {}),
        ...(isObj(override.content) ? override.content : {}),
      },
      themes: isObj(override.themes) ? override.themes : remoteDoc.themes,
    };
  }
  return remoteDoc;
}

/** Fixes anything wrong in a stored/loaded document so rendering can never crash. */
function normalize(raw) {
  const content = coerce(defaultContent, raw?.content);

  // Explicitly coerce close-mode settings and dailyLogs structures
  const rawSettings = isObj(raw?.content?.settings) ? raw.content.settings : {};
  const rawClosedMsg = rawSettings.closedMessage ?? content.settings?.closedMessage;
  content.settings = {
    ...content.settings,
    siteClosed: Boolean(rawSettings.siteClosed ?? content.settings?.siteClosed ?? false),
    closedMessage:
      typeof rawClosedMsg === "string" && rawClosedMsg.trim()
        ? rawClosedMsg
        : defaultContent.settings.closedMessage,
  };

  const rawDaily = isObj(raw?.content?.dailyLogs) ? raw.content.dailyLogs : {};
  content.dailyLogs = {
    heading:
      typeof rawDaily.heading === "string" && rawDaily.heading.trim()
        ? rawDaily.heading
        : defaultContent.dailyLogs.heading,
    intro:
      typeof rawDaily.intro === "string"
        ? rawDaily.intro
        : defaultContent.dailyLogs.intro,
    items: Array.isArray(rawDaily.items) ? rawDaily.items.filter(isObj) : [],
    calendarEvents: Array.isArray(rawDaily.calendarEvents) ? rawDaily.calendarEvents.filter(isObj) : [],
  };

  // keep every known section, in the saved order; insert dailylogs before contact if missing; home first
  const known = new Set(defaultContent.sections.map((s) => s.id));
  const seen = new Set();
  let list = content.sections.filter((s) => known.has(s.id) && !seen.has(s.id) && seen.add(s.id));
  for (const d of defaultContent.sections) {
    if (!seen.has(d.id)) {
      if (d.id === "dailylogs") {
        const contactIdx = list.findIndex((s) => s.id === "contact");
        if (contactIdx >= 0) {
          list.splice(contactIdx, 0, { ...d });
        } else {
          list.push({ ...d });
        }
      } else {
        list.push({ ...d });
      }
      seen.add(d.id);
    }
  }
  const home = list.find((s) => s.id === "home") || { ...defaultContent.sections[0] };
  list = [{ ...home, visible: true }, ...list.filter((s) => s.id !== "home")];
  content.sections = list.map((s) => ({ ...s, label: String(s.label || s.id).slice(0, 30), visible: s.visible !== false }));

  const customRaw = Array.isArray(raw?.themes?.custom) ? raw.themes.custom : [];
  const custom = customRaw
    .filter(isObj)
    .map((t) => sanitizeTheme(t))
    .filter((t, i, a) => a.findIndex((x) => x.id === t.id) === i)
    .filter((t) => !PRESET_THEMES.some((p) => p.id === t.id));
  const wanted = raw?.themes?.activeId;
  const activeId = [...PRESET_THEMES, ...custom].some((t) => t.id === wanted) ? wanted : DEFAULT_THEME_ID;

  return { content, themes: { activeId, custom } };
}

export function ContentProvider({ children }) {
  const adapter = getAdapter();
  const init = useRef(null);
  if (!init.current) {
    const syncRaw = adapter.loadSync ? adapter.loadSync() : null;
    init.current = normalize(mergeRemoteAndOverride(syncRaw));
  }

  const [doc, setDoc] = useState(init.current);
  const [savedStr, setSavedStr] = useState(() => JSON.stringify(init.current));
  const [status, setStatus] = useState({ state: "idle", msg: "" });
  const [ready, setReady] = useState(!!adapter.loadSync);

  const savedRef = useRef(init.current);
  const savedStrRef = useRef(savedStr);
  const docRef = useRef(doc);
  const saveQueueRef = useRef(Promise.resolve());

  useEffect(() => {
    docRef.current = doc;
  }, [doc]);

  useEffect(() => {
    savedStrRef.current = savedStr;
  }, [savedStr]);

  const applyLoadedDoc = useCallback((rawDoc) => {
    const n = normalize(mergeRemoteAndOverride(rawDoc));
    const nextStr = JSON.stringify(n);
    if (nextStr === savedStrRef.current) return;
    const wasDirty = JSON.stringify(docRef.current) !== savedStrRef.current;
    savedRef.current = n;
    savedStrRef.current = nextStr;
    setSavedStr(nextStr);
    if (!wasDirty) {
      setDoc(n);
    } else {
      // Preserve unrelated unsaved edits while syncing immediate-saved fields (settings/dailyLogs)
      setDoc((prev) => ({
        ...prev,
        content: {
          ...prev.content,
          settings: n.content.settings,
          dailyLogs: n.content.dailyLogs,
        },
      }));
    }
  }, []);

  const refreshContent = useCallback(async () => {
    try {
      const rawDoc = adapter.loadSync ? adapter.loadSync() : await adapter.load();
      applyLoadedDoc(rawDoc);
    } catch {
      /* ignore transient refresh failure */
    }
  }, [adapter, applyLoadedDoc]);

  // adapters without loadSync (a database) load after the first render
  useEffect(() => {
    if (adapter.loadSync) return;
    let alive = true;
    adapter
      .load()
      .then((d) => {
        if (!alive) return;
        const n = normalize(mergeRemoteAndOverride(d));
        const nextStr = JSON.stringify(n);
        savedRef.current = n;
        savedStrRef.current = nextStr;
        setDoc(n);
        setSavedStr(nextStr);
      })
      .catch(() => {
        if (!alive) return;
        const override = readLocalOverride();
        if (override) {
          const n = normalize(override);
          const nextStr = JSON.stringify(n);
          savedRef.current = n;
          savedStrRef.current = nextStr;
          setDoc(n);
          setSavedStr(nextStr);
        } else {
          setStatus({
            state: "error",
            msg: "Could not load saved data. Saving now would replace it with the starting content.",
          });
        }
      })
      .finally(() => alive && setReady(true));
    return () => {
      alive = false;
    };
  }, [adapter]);

  // Keep content synchronized across focus, visibility, storage, and custom update events without page reload
  useEffect(() => {
    const onFocus = () => {
      refreshContent();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") refreshContent();
    };
    const onStorage = (e) => {
      if (!e.key || e.key === LOCAL_OVERRIDE_KEY || e.key === "portfolio.data.v1") {
        refreshContent();
      }
    };
    const onContentEvent = () => {
      refreshContent();
    };

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("storage", onStorage);
    window.addEventListener(CONTENT_UPDATED_EVENT, onContentEvent);

    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible" && !window.location.pathname.startsWith("/admin")) {
        refreshContent();
      }
    }, 15000);

    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(CONTENT_UPDATED_EVENT, onContentEvent);
      window.clearInterval(timer);
    };
  }, [refreshContent]);

  const docStr = useMemo(() => JSON.stringify(doc), [doc]);
  const dirty = docStr !== savedStr;

  const allThemes = useMemo(() => [...PRESET_THEMES, ...doc.themes.custom], [doc.themes.custom]);
  const activeTheme = useMemo(
    () => allThemes.find((t) => t.id === doc.themes.activeId) || PRESET_THEMES[0],
    [allThemes, doc.themes.activeId]
  );

  // apply theme before the first paint so there is no flash of the wrong colours
  useLayoutEffect(() => {
    applyTheme(activeTheme);
  }, [activeTheme]);

  // browser tab title + description
  const { seoTitle, seoDescription } = doc.content.settings;
  useEffect(() => {
    if (!window.location.pathname.startsWith("/admin") && seoTitle) document.title = seoTitle;
    if (seoDescription) document.querySelector('meta[name="description"]')?.setAttribute("content", seoDescription);
  }, [seoTitle, seoDescription]);

  /* ---------------------------- actions ---------------------------- */
  const updateAt = useCallback(
    (path, value) => setDoc((d) => ({ ...d, content: setIn(d.content, path, value) })),
    []
  );

  const setActiveTheme = useCallback(
    (id) => setDoc((d) => ({ ...d, themes: { ...d.themes, activeId: id } })),
    []
  );

  const upsertTheme = useCallback(
    (theme) =>
      setDoc((d) => {
        const t = sanitizeTheme(theme);
        const exists = d.themes.custom.some((x) => x.id === t.id);
        return {
          ...d,
          themes: {
            ...d.themes,
            custom: exists ? d.themes.custom.map((x) => (x.id === t.id ? t : x)) : [...d.themes.custom, t],
          },
        };
      }),
    []
  );

  const deleteTheme = useCallback(
    (id) =>
      setDoc((d) => ({
        ...d,
        themes: {
          activeId: d.themes.activeId === id ? DEFAULT_THEME_ID : d.themes.activeId,
          custom: d.themes.custom.filter((x) => x.id !== id),
        },
      })),
    []
  );

  const resetContent = useCallback(() => setDoc((d) => ({ ...d, content: normalize(null).content })), []);
  const resetThemes = useCallback(() => setDoc((d) => ({ ...d, themes: normalize(null).themes })), []);
  const importDoc = useCallback((raw) => setDoc(normalize(raw)), []);

  const exportDoc = useCallback(
    () => ({ version: 1, updatedAt: new Date().toISOString(), content: doc.content, themes: doc.themes }),
    [doc]
  );

  const persistSnapshot = useCallback(
    async (payload) => {
      let persistedRemote = false;
      if (adapter.local) {
        await adapter.save(payload);
        clearLocalOverride();
        persistedRemote = true;
      } else if (adapter.supabase) {
        try {
          const { data } = await adapter.supabase.auth.getSession();
          if (data?.session) {
            await adapter.save(payload);
            clearLocalOverride();
            persistedRemote = true;
          }
        } catch {
          persistedRemote = false;
        }
      }

      if (!persistedRemote) {
        writeLocalOverride(payload);
      }
      return persistedRemote;
    },
    [adapter]
  );

  const saveSettingsImmediate = useCallback(
    (patch) => {
      if (!isObj(patch)) return Promise.resolve(false);
      const task = saveQueueRef.current.then(async () => {
        setStatus({ state: "saving", msg: "Saving…" });
        try {
          const base = savedRef.current;
          const nextSettings = {
            ...base.content.settings,
            ...patch,
          };
          const nextSaved = normalize({
            content: {
              ...base.content,
              settings: nextSettings,
            },
            themes: base.themes,
          });
          const payload = {
            version: 1,
            updatedAt: new Date().toISOString(),
            content: nextSaved.content,
            themes: nextSaved.themes,
          };

          await persistSnapshot(payload);

          const nextSavedStr = JSON.stringify(nextSaved);
          savedRef.current = nextSaved;
          savedStrRef.current = nextSavedStr;
          setSavedStr(nextSavedStr);

          setDoc((prev) => ({
            ...prev,
            content: {
              ...prev.content,
              settings: {
                ...prev.content.settings,
                ...patch,
                siteClosed: nextSaved.content.settings.siteClosed,
                closedMessage: nextSaved.content.settings.closedMessage,
              },
            },
          }));

          setStatus({ state: "saved", msg: "All changes saved" });
          window.dispatchEvent(new CustomEvent(CONTENT_UPDATED_EVENT, { detail: { updatedAt: payload.updatedAt } }));
          return true;
        } catch (e) {
          setStatus({ state: "error", msg: `Could not save: ${e?.message || "storage unavailable"}` });
          return false;
        }
      });
      saveQueueRef.current = task.catch(() => false);
      return task;
    },
    [persistSnapshot]
  );

  const saveDailyLogsImmediate = useCallback(
    (dailyLogsPatch) => {
      if (!isObj(dailyLogsPatch)) return Promise.resolve(false);
      const task = saveQueueRef.current.then(async () => {
        setStatus({ state: "saving", msg: "Saving…" });
        try {
          const base = savedRef.current;
          const nextDailyLogs = {
            ...base.content.dailyLogs,
            ...dailyLogsPatch,
          };
          const nextSaved = normalize({
            content: {
              ...base.content,
              dailyLogs: nextDailyLogs,
            },
            themes: base.themes,
          });
          const payload = {
            version: 1,
            updatedAt: new Date().toISOString(),
            content: nextSaved.content,
            themes: nextSaved.themes,
          };

          await persistSnapshot(payload);

          const nextSavedStr = JSON.stringify(nextSaved);
          savedRef.current = nextSaved;
          savedStrRef.current = nextSavedStr;
          setSavedStr(nextSavedStr);

          setDoc((prev) => ({
            ...prev,
            content: {
              ...prev.content,
              dailyLogs: nextSaved.content.dailyLogs,
            },
          }));

          setStatus({ state: "saved", msg: "All changes saved" });
          window.dispatchEvent(new CustomEvent(CONTENT_UPDATED_EVENT, { detail: { updatedAt: payload.updatedAt } }));
          return true;
        } catch (e) {
          setStatus({ state: "error", msg: `Could not save: ${e?.message || "storage unavailable"}` });
          return false;
        }
      });
      saveQueueRef.current = task.catch(() => false);
      return task;
    },
    [persistSnapshot]
  );

  const save = useCallback(async () => {
    const task = saveQueueRef.current.then(async () => {
      setStatus({ state: "saving", msg: "Saving…" });
      const currentDoc = docRef.current;
      const payload = {
        version: 1,
        updatedAt: new Date().toISOString(),
        content: currentDoc.content,
        themes: currentDoc.themes,
      };
      try {
        await adapter.save(payload);
        clearLocalOverride();
        const nextStr = JSON.stringify(currentDoc);
        savedRef.current = currentDoc;
        savedStrRef.current = nextStr;
        setSavedStr(nextStr);
        setStatus({ state: "saved", msg: "All changes saved" });
        window.dispatchEvent(new CustomEvent(CONTENT_UPDATED_EVENT, { detail: { updatedAt: payload.updatedAt } }));
        return true;
      } catch (e) {
        setStatus({ state: "error", msg: `Could not save: ${e?.message || "storage unavailable"}` });
        return false;
      }
    });
    saveQueueRef.current = task.catch(() => false);
    return task;
  }, [adapter]);

  const discard = useCallback(async () => {
    const d = adapter.loadSync ? adapter.loadSync() : await adapter.load();
    const n = normalize(mergeRemoteAndOverride(d));
    const nextStr = JSON.stringify(n);
    savedRef.current = n;
    savedStrRef.current = nextStr;
    setDoc(n);
    setSavedStr(nextStr);
    setStatus({ state: "idle", msg: "" });
  }, [adapter]);

  const value = useMemo(
    () => ({
      content: doc.content,
      themes: { all: allThemes, active: activeTheme, activeId: doc.themes.activeId, custom: doc.themes.custom },
      dirty,
      status,
      ready,
      adapter,
      updateAt,
      setActiveTheme,
      upsertTheme,
      deleteTheme,
      resetContent,
      resetThemes,
      importDoc,
      exportDoc,
      save,
      saveSettingsImmediate,
      saveDailyLogsImmediate,
      refreshContent,
      discard,
    }),
    [
      doc,
      allThemes,
      activeTheme,
      dirty,
      status,
      ready,
      adapter,
      updateAt,
      setActiveTheme,
      upsertTheme,
      deleteTheme,
      resetContent,
      resetThemes,
      importDoc,
      exportDoc,
      save,
      saveSettingsImmediate,
      saveDailyLogsImmediate,
      refreshContent,
      discard,
    ]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useContent() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useContent must be used inside <ContentProvider>");
  return v;
}
