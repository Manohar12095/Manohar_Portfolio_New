import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Award,
  CalendarDays,
  Check,
  Edit3,
  ExternalLink,
  FileText,
  Film,
  Image as ImageIcon,
  Link2,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Unplug,
  Upload,
  X,
} from "lucide-react";
import { useContent } from "../context/ContentContext";
import {
  deleteDailyLog,
  loadDailyLogs,
  saveDailyLog,
  sortAndFilterDailyLogs,
  uploadDailyLogMedia,
} from "../lib/dailyLogsStore";
import {
  IN_NET_CALENDAR_CONFIG,
  connectInNetCalendar,
  createCalendarEvent,
  deleteCalendarEvent,
  disconnectInNetCalendar,
  fetchCalendarEvents,
  getCalendarConnectionState,
  syncCalendarEvents,
  updateCalendarEvent,
} from "../lib/inNetCalendar";
import { safeUrl, toImageUrl } from "../lib/url";
import { MediaPicker } from "./MediaLibrary";

function todayIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function linesToArray(text) {
  return String(text || "")
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function arrayToLines(arr) {
  return Array.isArray(arr) ? arr.filter(Boolean).join("\n") : "";
}

function emptyLogDraft() {
  return {
    id: "",
    date: todayIso(),
    title: "",
    details: "",
    worksText: "",
    achievementsText: "",
    documentUrl: "",
    documentLabel: "Visit Document",
    images: [],
    videos: [],
    calendarEventId: "",
    syncToCalendar: false,
  };
}

function emptyEventDraft(defaultDate = todayIso()) {
  return {
    id: "",
    title: "",
    date: defaultDate,
    startTime: "09:00",
    endTime: "10:00",
    category: "Daily Log",
    description: "",
  };
}

export default function DailyLogsTab({ isViewer = false }) {
  const { content, saveDailyLogsImmediate } = useContent();
  const contentCtx = useMemo(
    () => ({ content, saveDailyLogsImmediate }),
    [content, saveDailyLogsImmediate]
  );

  /* ----------------------------- daily logs state ---------------------------- */
  const [logs, setLogs] = useState(() => loadDailyLogs(content));
  const [draft, setDraft] = useState(() => emptyLogDraft());
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState("date-desc");
  const [filterBy, setFilterBy] = useState("all");
  const [savingLog, setSavingLog] = useState(false);
  const [uploadingKind, setUploadingKind] = useState("");
  const [imageUrlInput, setImageUrlInput] = useState("");
  const [videoUrlInput, setVideoUrlInput] = useState("");
  const [pickerKind, setPickerKind] = useState("");
  const [confirmDeleteLogId, setConfirmDeleteLogId] = useState("");
  const [logStatus, setLogStatus] = useState({ type: "", text: "" });
  const formRef = useRef(null);

  /* -------------------------- in-net calendar state -------------------------- */
  const [calConn, setCalConn] = useState(() => getCalendarConnectionState());
  const [calEvents, setCalEvents] = useState([]);
  const [calLoading, setCalLoading] = useState(false);
  const [calSyncing, setCalSyncing] = useState(false);
  const [calEmail, setCalEmail] = useState(
    () => getCalendarConnectionState().email || IN_NET_CALENDAR_CONFIG.accountEmail
  );
  const [calPassword, setCalPassword] = useState("");
  const [calConnecting, setCalConnecting] = useState(false);
  const [calStatus, setCalStatus] = useState({ type: "", text: "" });
  const [showEventForm, setShowEventForm] = useState(false);
  const [eventDraft, setEventDraft] = useState(() => emptyEventDraft());
  const [savingEvent, setSavingEvent] = useState(false);

  // Sync logs when content changes or custom event fires
  useEffect(() => {
    setLogs(loadDailyLogs(content));
  }, [content]);

  useEffect(() => {
    const onLogsUpdated = () => setLogs(loadDailyLogs(content));
    window.addEventListener("portfolio:dailylogs-updated", onLogsUpdated);
    return () => window.removeEventListener("portfolio:dailylogs-updated", onLogsUpdated);
  }, [content]);

  const refreshCalendar = useCallback(async () => {
    setCalLoading(true);
    try {
      const res = await fetchCalendarEvents({ content });
      if (Array.isArray(res?.events)) setCalEvents(res.events);
      if (res?.connection) setCalConn(res.connection);
      else setCalConn(getCalendarConnectionState());
    } catch (err) {
      setCalStatus({ type: "err", text: err?.message || "Could not load calendar events." });
    } finally {
      setCalLoading(false);
    }
  }, [content]);

  useEffect(() => {
    refreshCalendar();
    const onCalUpdated = () => {
      setCalConn(getCalendarConnectionState());
      refreshCalendar();
    };
    window.addEventListener("portfolio:calendar-updated", onCalUpdated);
    return () => window.removeEventListener("portfolio:calendar-updated", onCalUpdated);
  }, [refreshCalendar]);

  const visibleLogs = useMemo(
    () => sortAndFilterDailyLogs(logs, { sortBy, search, filter: filterBy }),
    [logs, sortBy, search, filterBy]
  );

  /* ----------------------------- media handlers ------------------------------ */
  const handleFileUpload = async (e, kind) => {
    const files = [...(e.target.files || [])];
    e.target.value = "";
    if (!files.length || isViewer) return;
    setUploadingKind(kind);
    setLogStatus({ type: "", text: "" });
    try {
      const uploaded = [];
      for (const file of files) {
        const res = await uploadDailyLogMedia(file, kind);
        if (res?.url) {
          uploaded.push({
            url: res.url,
            name: res.name || file.name,
            path: res.path || "",
          });
        }
      }
      if (uploaded.length) {
        setDraft((prev) => ({
          ...prev,
          [kind === "video" ? "videos" : "images"]: [
            ...prev[kind === "video" ? "videos" : "images"],
            ...uploaded,
          ],
        }));
        setLogStatus({
          type: "ok",
          text: `Uploaded ${uploaded.length} ${kind}${uploaded.length === 1 ? "" : "s"} to cloud storage.`,
        });
      }
    } catch (err) {
      setLogStatus({ type: "err", text: err?.message || `Could not upload ${kind}.` });
    } finally {
      setUploadingKind("");
    }
  };

  const addMediaUrl = (kind) => {
    if (isViewer) return;
    const raw = kind === "video" ? videoUrlInput : imageUrlInput;
    const cleaned = safeUrl(raw);
    if (!cleaned) {
      setLogStatus({ type: "err", text: "Enter a valid https:// or /... media link." });
      return;
    }
    const field = kind === "video" ? "videos" : "images";
    setDraft((prev) => ({
      ...prev,
      [field]: [...prev[field], { url: cleaned, name: cleaned.split("/").pop() || kind }],
    }));
    if (kind === "video") setVideoUrlInput("");
    else setImageUrlInput("");
    setLogStatus({ type: "", text: "" });
  };

  const removeMediaItem = (kind, idx) => {
    if (isViewer) return;
    const field = kind === "video" ? "videos" : "images";
    setDraft((prev) => ({
      ...prev,
      [field]: prev[field].filter((_, i) => i !== idx),
    }));
  };

  /* --------------------------- daily log CRUD AJAX --------------------------- */
  const handleSaveLog = async (e) => {
    e.preventDefault();
    if (isViewer || savingLog) return;

    const cleanDate = (draft.date || "").trim() || todayIso();
    const works = linesToArray(draft.worksText);
    const achievements = linesToArray(draft.achievementsText);
    const docUrl = draft.documentUrl.trim() ? safeUrl(draft.documentUrl) : "";

    if (draft.documentUrl.trim() && !docUrl) {
      setLogStatus({ type: "err", text: "Document link must start with https://, http://, or /." });
      return;
    }
    if (!draft.title.trim() && !draft.details.trim() && works.length === 0 && achievements.length === 0) {
      setLogStatus({
        type: "err",
        text: "Add at least a title, daily details, works, or achievements before saving.",
      });
      return;
    }

    setSavingLog(true);
    setLogStatus({ type: "", text: "" });
    try {
      let calendarEventId = draft.calendarEventId || "";
      if (draft.syncToCalendar) {
        const eventTitle = draft.title.trim() || `Daily Log (${cleanDate})`;
        const eventDesc = [
          draft.details.trim(),
          works.length ? `Works: ${works.join("; ")}` : "",
          achievements.length ? `Achievements: ${achievements.join("; ")}` : "",
        ]
          .filter(Boolean)
          .join("\n");

        if (calendarEventId) {
          const updated = await updateCalendarEvent(
            calendarEventId,
            {
              title: eventTitle,
              date: cleanDate,
              description: eventDesc,
              category: "Daily Log",
            },
            contentCtx
          );
          if (updated?.events) setCalEvents(updated.events);
        } else {
          const created = await createCalendarEvent(
            {
              title: eventTitle,
              date: cleanDate,
              startTime: "09:00",
              endTime: "10:00",
              category: "Daily Log",
              description: eventDesc,
            },
            contentCtx
          );
          if (created?.event?.id) calendarEventId = created.event.id;
          if (created?.events) setCalEvents(created.events);
        }
      }

      const payload = {
        id: draft.id || undefined,
        date: cleanDate,
        title: draft.title.trim(),
        details: draft.details.trim(),
        works,
        achievements,
        documentUrl: docUrl,
        documentLabel: draft.documentLabel.trim() || "Visit Document",
        images: draft.images,
        videos: draft.videos,
        calendarEventId,
      };

      const nextList = await saveDailyLog(payload, contentCtx);
      if (Array.isArray(nextList)) setLogs(nextList);
      else setLogs(loadDailyLogs(content));

      const wasEditing = !!draft.id;
      setDraft(emptyLogDraft());
      setLogStatus({
        type: "ok",
        text: wasEditing
          ? "Daily log updated via AJAX."
          : "Daily log published via AJAX.",
      });
    } catch (err) {
      setLogStatus({ type: "err", text: err?.message || "Could not save daily log." });
    } finally {
      setSavingLog(false);
    }
  };

  const handleEditLog = (entry) => {
    setDraft({
      id: entry.id || "",
      date: entry.date || todayIso(),
      title: entry.title || "",
      details: entry.details || "",
      worksText: arrayToLines(entry.works),
      achievementsText: arrayToLines(entry.achievements),
      documentUrl: entry.documentUrl || "",
      documentLabel: entry.documentLabel || "Visit Document",
      images: Array.isArray(entry.images) ? entry.images : [],
      videos: Array.isArray(entry.videos) ? entry.videos : [],
      calendarEventId: entry.calendarEventId || "",
      syncToCalendar: Boolean(entry.calendarEventId),
    });
    setLogStatus({ type: "", text: "" });
    formRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  };

  const handleDeleteLog = async (id) => {
    if (isViewer || !id) return;
    setLogStatus({ type: "", text: "" });
    try {
      const nextList = await deleteDailyLog(id, contentCtx);
      if (Array.isArray(nextList)) setLogs(nextList);
      if (draft.id === id) setDraft(emptyLogDraft());
      setConfirmDeleteLogId("");
      setLogStatus({ type: "ok", text: "Daily log deleted." });
    } catch (err) {
      setLogStatus({ type: "err", text: err?.message || "Could not delete daily log." });
    }
  };

  /* ------------------------ in-net calendar handlers ------------------------- */
  const handleConnectCalendar = async (e) => {
    e.preventDefault();
    if (isViewer || calConnecting) return;
    setCalConnecting(true);
    setCalStatus({ type: "", text: "" });
    try {
      const res = await connectInNetCalendar({
        email: calEmail.trim() || IN_NET_CALENDAR_CONFIG.accountEmail,
        password: calPassword,
      });
      setCalConn(getCalendarConnectionState());
      setCalPassword("");
      if (res?.connected) {
        const synced = await syncCalendarEvents(contentCtx);
        if (Array.isArray(synced?.events)) setCalEvents(synced.events);
        setCalConn(synced?.connection || getCalendarConnectionState());
        setCalStatus({ type: "ok", text: "Connected and synced with In-Net Calendar." });
      } else {
        setCalStatus({
          type: "ok",
          text: res?.message || "Saved local connection profile; remote session requires In-Net Calendar credentials.",
        });
      }
    } catch (err) {
      setCalStatus({ type: "err", text: err?.message || "Calendar connection failed." });
    } finally {
      setCalConnecting(false);
    }
  };

  const handleDisconnectCalendar = () => {
    if (isViewer) return;
    disconnectInNetCalendar();
    setCalConn(getCalendarConnectionState());
    setCalStatus({ type: "ok", text: "Disconnected In-Net Calendar session." });
  };

  const handleSyncNow = async () => {
    if (isViewer || calSyncing) return;
    setCalSyncing(true);
    setCalStatus({ type: "", text: "" });
    try {
      const res = await syncCalendarEvents(contentCtx);
      if (Array.isArray(res?.events)) setCalEvents(res.events);
      setCalConn(res?.connection || getCalendarConnectionState());
      setCalStatus({
        type: "ok",
        text: `Synced ${res?.syncedCount ?? res?.events?.length ?? 0} calendar event(s) via AJAX.`,
      });
    } catch (err) {
      setCalStatus({ type: "err", text: err?.message || "Sync failed." });
    } finally {
      setCalSyncing(false);
    }
  };

  const handleSaveCalendarEvent = async (e) => {
    e.preventDefault();
    if (isViewer || savingEvent) return;
    if (!eventDraft.title.trim()) {
      setCalStatus({ type: "err", text: "Event title is required." });
      return;
    }
    setSavingEvent(true);
    setCalStatus({ type: "", text: "" });
    try {
      const payload = {
        title: eventDraft.title.trim(),
        date: eventDraft.date || todayIso(),
        startTime: eventDraft.startTime || "09:00",
        endTime: eventDraft.endTime || "10:00",
        category: eventDraft.category.trim() || "Daily Log",
        description: eventDraft.description.trim(),
      };
      let res;
      if (eventDraft.id) {
        res = await updateCalendarEvent(eventDraft.id, payload, contentCtx);
      } else {
        res = await createCalendarEvent(payload, contentCtx);
      }
      if (Array.isArray(res?.events)) setCalEvents(res.events);
      setShowEventForm(false);
      setEventDraft(emptyEventDraft());
      setCalStatus({
        type: "ok",
        text: eventDraft.id
          ? res?.syncedRemote
            ? "Calendar event updated & synced."
            : "Calendar event updated (queued for remote sync)."
          : res?.syncedRemote
            ? "Calendar event created & synced."
            : "Calendar event created (queued for remote sync).",
      });
    } catch (err) {
      setCalStatus({ type: "err", text: err?.message || "Could not save calendar event." });
    } finally {
      setSavingEvent(false);
    }
  };

  const handleEditCalendarEvent = (ev) => {
    setEventDraft({
      id: ev.id,
      title: ev.title || "",
      date: ev.date || todayIso(),
      startTime: ev.startTime || "09:00",
      endTime: ev.endTime || "10:00",
      category: ev.category || "Daily Log",
      description: ev.description || "",
    });
    setShowEventForm(true);
  };

  const handleDeleteCalendarEvent = async (eventId) => {
    if (isViewer || !eventId) return;
    setCalStatus({ type: "", text: "" });
    try {
      const res = await deleteCalendarEvent(eventId, contentCtx);
      if (Array.isArray(res?.events)) setCalEvents(res.events);
      if (eventDraft.id === eventId) {
        setShowEventForm(false);
        setEventDraft(emptyEventDraft());
      }
      setCalStatus({ type: "ok", text: "Calendar event removed." });
    } catch (err) {
      setCalStatus({ type: "err", text: err?.message || "Could not remove event." });
    }
  };

  const sortedEvents = useMemo(
    () =>
      [...calEvents].sort((a, b) =>
        `${b.date || ""} ${b.startTime || ""}`.localeCompare(`${a.date || ""} ${a.startTime || ""}`)
      ),
    [calEvents]
  );

  return (
    <div className="adm-tab">
      {isViewer && (
        <div className="adm-ro-banner" role="status">
          <Lock size={16} aria-hidden="true" />
          <span>Viewer Mode (Read-Only): Creating, editing, deleting logs, uploading media, and calendar mutations are disabled.</span>
        </div>
      )}

      <div className="adm-daily-grid">
        {/* Left column: Daily log editor + entries list */}
        <div className="adm-daily-col">
          <section className="adm-block" ref={formRef} aria-label={draft.id ? "Edit daily log" : "Create daily log"}>
            <div className="adm-objects-head">
              <h3 className="adm-block-title">
                <CalendarDays size={18} aria-hidden="true" />
                {draft.id ? "Edit Daily Log Entry" : "New Daily Log Entry"}
              </h3>
              {draft.id && (
                <button
                  type="button"
                  className="adm-btn adm-btn-sm"
                  disabled={isViewer}
                  onClick={() => {
                    setDraft(emptyLogDraft());
                    setLogStatus({ type: "", text: "" });
                  }}
                >
                  <X size={14} /> Cancel edit
                </button>
              )}
            </div>

            <form className="adm-form" onSubmit={handleSaveLog} noValidate>
              <div className="adm-daily-form-row">
                <div className="adm-field">
                  <label htmlFor="dl-date">Date</label>
                  <input
                    id="dl-date"
                    type="date"
                    value={draft.date}
                    disabled={isViewer || savingLog}
                    onChange={(e) => setDraft((d) => ({ ...d, date: e.target.value }))}
                  />
                </div>
                <div className="adm-field">
                  <label htmlFor="dl-title">
                    Title <small>(optional)</small>
                  </label>
                  <input
                    id="dl-title"
                    type="text"
                    placeholder="e.g. Portfolio 60 FPS & In-Net Calendar Integration"
                    value={draft.title}
                    disabled={isViewer || savingLog}
                    onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
                  />
                </div>
              </div>

              <div className="adm-field">
                <label htmlFor="dl-details">Daily Details</label>
                <textarea
                  id="dl-details"
                  rows={3}
                  placeholder="Summary of what happened today, key context, and technical notes..."
                  value={draft.details}
                  disabled={isViewer || savingLog}
                  onChange={(e) => setDraft((d) => ({ ...d, details: e.target.value }))}
                />
              </div>

              <div className="adm-daily-form-row">
                <div className="adm-field">
                  <label htmlFor="dl-works">
                    Daily Works <small>(one per line)</small>
                  </label>
                  <textarea
                    id="dl-works"
                    rows={4}
                    placeholder={"Implemented daily logs store\nFixed mobile admin cascade\nConnected calendar API"}
                    value={draft.worksText}
                    disabled={isViewer || savingLog}
                    onChange={(e) => setDraft((d) => ({ ...d, worksText: e.target.value }))}
                  />
                </div>
                <div className="adm-field">
                  <label htmlFor="dl-achievements">
                    Achievements <small>(one per line)</small>
                  </label>
                  <textarea
                    id="dl-achievements"
                    rows={4}
                    placeholder={"Zero horizontal overflow on 400px\n60 FPS WebGL frame pacing"}
                    value={draft.achievementsText}
                    disabled={isViewer || savingLog}
                    onChange={(e) => setDraft((d) => ({ ...d, achievementsText: e.target.value }))}
                  />
                </div>
              </div>

              <div className="adm-daily-form-row">
                <div className="adm-field">
                  <label htmlFor="dl-doc-url">
                    Optional Document Link <small>(shown as “Visit Document” on /dailylog)</small>
                  </label>
                  <input
                    id="dl-doc-url"
                    type="url"
                    placeholder="https://docs.google.com/..."
                    value={draft.documentUrl}
                    disabled={isViewer || savingLog}
                    onChange={(e) => setDraft((d) => ({ ...d, documentUrl: e.target.value }))}
                  />
                </div>
                <div className="adm-field">
                  <label htmlFor="dl-doc-label">Document Button Label</label>
                  <input
                    id="dl-doc-label"
                    type="text"
                    placeholder="Visit Document"
                    value={draft.documentLabel}
                    disabled={isViewer || savingLog}
                    onChange={(e) => setDraft((d) => ({ ...d, documentLabel: e.target.value }))}
                  />
                </div>
              </div>

              {/* Images Upload / URL / Library */}
              <fieldset className="adm-group">
                <legend>Images ({draft.images.length})</legend>
                <div className="adm-daily-upload-bar">
                  <label className={`adm-btn adm-btn-sm${isViewer ? " is-disabled" : ""}`} style={{ marginBottom: 0, cursor: isViewer ? "not-allowed" : "pointer" }}>
                    <Upload size={14} aria-hidden="true" />
                    {uploadingKind === "image" ? "Uploading…" : "Upload Image(s)"}
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      hidden
                      disabled={isViewer || uploadingKind === "image"}
                      onChange={(e) => handleFileUpload(e, "image")}
                    />
                  </label>
                  <button
                    type="button"
                    className="adm-btn adm-btn-sm"
                    disabled={isViewer}
                    onClick={() => setPickerKind("image")}
                  >
                    <ImageIcon size={14} /> Choose from Library
                  </button>
                </div>
                <div className="adm-daily-upload-bar">
                  <input
                    type="url"
                    aria-label="Paste image URL"
                    placeholder="Or paste image URL (https://... or Google Drive link)"
                    value={imageUrlInput}
                    disabled={isViewer}
                    onChange={(e) => setImageUrlInput(e.target.value)}
                    style={{ flex: "1 1 200px" }}
                  />
                  <button
                    type="button"
                    className="adm-btn adm-btn-sm"
                    disabled={isViewer || !imageUrlInput.trim()}
                    onClick={() => addMediaUrl("image")}
                  >
                    <Plus size={14} /> Add URL
                  </button>
                </div>
                {draft.images.length > 0 && (
                  <div className="adm-daily-media-grid">
                    {draft.images.map((img, idx) => (
                      <div key={`${img.url}-${idx}`} className="adm-daily-media-item">
                        <img
                          className="adm-daily-media-thumb"
                          src={toImageUrl(img.url)}
                          alt={img.name || `Image ${idx + 1}`}
                          referrerPolicy="no-referrer"
                        />
                        <span className="adm-daily-media-name">{img.name || "Image"}</span>
                        <button
                          type="button"
                          className="adm-btn adm-btn-sm"
                          disabled={isViewer}
                          onClick={() => removeMediaItem("image", idx)}
                          aria-label={`Remove image ${img.name || idx + 1}`}
                        >
                          <Trash2 size={13} /> Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </fieldset>

              {/* Videos Upload / URL / Library */}
              <fieldset className="adm-group">
                <legend>Videos ({draft.videos.length})</legend>
                <div className="adm-daily-upload-bar">
                  <label className={`adm-btn adm-btn-sm${isViewer ? " is-disabled" : ""}`} style={{ marginBottom: 0, cursor: isViewer ? "not-allowed" : "pointer" }}>
                    <Upload size={14} aria-hidden="true" />
                    {uploadingKind === "video" ? "Uploading…" : "Upload Video(s)"}
                    <input
                      type="file"
                      accept="video/*"
                      multiple
                      hidden
                      disabled={isViewer || uploadingKind === "video"}
                      onChange={(e) => handleFileUpload(e, "video")}
                    />
                  </label>
                  <button
                    type="button"
                    className="adm-btn adm-btn-sm"
                    disabled={isViewer}
                    onClick={() => setPickerKind("video")}
                  >
                    <Film size={14} /> Choose from Library
                  </button>
                </div>
                <div className="adm-daily-upload-bar">
                  <input
                    type="url"
                    aria-label="Paste video URL"
                    placeholder="Or paste video URL (.mp4, YouTube, or Drive)"
                    value={videoUrlInput}
                    disabled={isViewer}
                    onChange={(e) => setVideoUrlInput(e.target.value)}
                    style={{ flex: "1 1 200px" }}
                  />
                  <button
                    type="button"
                    className="adm-btn adm-btn-sm"
                    disabled={isViewer || !videoUrlInput.trim()}
                    onClick={() => addMediaUrl("video")}
                  >
                    <Plus size={14} /> Add URL
                  </button>
                </div>
                {draft.videos.length > 0 && (
                  <div className="adm-daily-media-grid">
                    {draft.videos.map((vid, idx) => (
                      <div key={`${vid.url}-${idx}`} className="adm-daily-media-item">
                        <div className="adm-daily-media-thumb" style={{ display: "grid", placeItems: "center" }}>
                          <Film size={22} aria-hidden="true" />
                        </div>
                        <span className="adm-daily-media-name">{vid.name || vid.url}</span>
                        <button
                          type="button"
                          className="adm-btn adm-btn-sm"
                          disabled={isViewer}
                          onClick={() => removeMediaItem("video", idx)}
                          aria-label={`Remove video ${vid.name || idx + 1}`}
                        >
                          <Trash2 size={13} /> Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </fieldset>

              <div className="adm-field adm-toggle">
                <input
                  id="dl-sync-cal"
                  type="checkbox"
                  checked={draft.syncToCalendar}
                  disabled={isViewer || savingLog}
                  onChange={(e) => setDraft((d) => ({ ...d, syncToCalendar: e.target.checked }))}
                />
                <label htmlFor="dl-sync-cal">
                  Also create/update In-Net Calendar event for this log
                  <small>Keeps your In-Net Calendar schedule synchronized with this daily log entry.</small>
                </label>
              </div>

              {logStatus.text && (
                <p className={logStatus.type === "err" ? "adm-err" : "adm-ok"} role="status">
                  {logStatus.text}
                </p>
              )}

              <div className="adm-inline">
                <button
                  type="submit"
                  className="adm-btn adm-btn-primary"
                  disabled={isViewer || savingLog || !!uploadingKind}
                >
                  <Check size={16} />
                  {savingLog ? "Saving…" : draft.id ? "Update Daily Log" : "Publish Daily Log"}
                </button>
                <a className="adm-btn" href="/dailylog" target="_blank" rel="noopener noreferrer">
                  <ExternalLink size={15} /> Preview /dailylog
                </a>
              </div>
            </form>
          </section>

          {/* Existing Daily Logs List */}
          <section className="adm-block" aria-label="Published daily logs">
            <div className="adm-objects-head">
              <h3 className="adm-block-title">
                Published Daily Logs <em>{logs.length}</em>
              </h3>
            </div>

            <div className="adm-daily-toolbar">
              <div style={{ position: "relative", flex: "1 1 180px", minWidth: 0 }}>
                <Search
                  size={15}
                  aria-hidden="true"
                  style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--a-soft)" }}
                />
                <input
                  type="search"
                  aria-label="Search daily logs"
                  placeholder="Search logs, works, achievements..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  style={{ paddingLeft: 32 }}
                />
              </div>
              <select aria-label="Sort daily logs" value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
                <option value="date-desc">Newest Date First</option>
                <option value="date-asc">Oldest Date First</option>
                <option value="updated-desc">Recently Updated</option>
              </select>
              <select aria-label="Filter daily logs" value={filterBy} onChange={(e) => setFilterBy(e.target.value)}>
                <option value="all">All Logs</option>
                <option value="achievements">With Achievements</option>
                <option value="media">With Media</option>
                <option value="document">With Document</option>
              </select>
            </div>

            {visibleLogs.length === 0 ? (
              <p className="adm-empty">No daily log entries match your current filter.</p>
            ) : (
              <div className="adm-daily-list">
                {visibleLogs.map((entry) => {
                  const docHref = safeUrl(entry.documentUrl);
                  return (
                    <article key={entry.id} className="adm-daily-card">
                      <div className="adm-daily-card-head">
                        <div style={{ display: "grid", gap: 4, minWidth: 0 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                            <span className="adm-daily-date-pill">{entry.date}</span>
                            {entry.calendarEventId && (
                              <span className="adm-daily-chip">
                                <CalendarDays size={12} /> Calendar Linked
                              </span>
                            )}
                          </div>
                          <strong>{entry.title || `Daily Log · ${entry.date}`}</strong>
                        </div>
                        <div className="adm-row-actions">
                          <button
                            type="button"
                            disabled={isViewer}
                            onClick={() => handleEditLog(entry)}
                            aria-label={`Edit log ${entry.title || entry.date}`}
                          >
                            <Edit3 size={14} /> Edit
                          </button>
                          {confirmDeleteLogId === entry.id ? (
                            <button
                              type="button"
                              className="adm-confirm"
                              disabled={isViewer}
                              onClick={() => handleDeleteLog(entry.id)}
                            >
                              Confirm Delete
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="is-danger"
                              disabled={isViewer}
                              onClick={() => setConfirmDeleteLogId(entry.id)}
                              aria-label={`Delete log ${entry.title || entry.date}`}
                            >
                              <Trash2 size={14} /> Delete
                            </button>
                          )}
                        </div>
                      </div>

                      {entry.details && <p className="adm-note" style={{ color: "var(--a-ink)" }}>{entry.details}</p>}

                      {Array.isArray(entry.works) && entry.works.length > 0 && (
                        <div>
                          <span className="adm-label-sm" style={{ marginTop: 0 }}>Daily Works</span>
                          <ul className="adm-daily-bullets">
                            {entry.works.map((w, idx) => (
                              <li key={idx}>{w}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {Array.isArray(entry.achievements) && entry.achievements.length > 0 && (
                        <div>
                          <span className="adm-label-sm" style={{ marginTop: 0 }}>
                            <Award size={13} style={{ verticalAlign: "-2px", marginRight: 4 }} />
                            Achievements
                          </span>
                          <ul className="adm-daily-bullets">
                            {entry.achievements.map((a, idx) => (
                              <li key={idx}>{a}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      <div className="adm-daily-chip-row">
                        {Array.isArray(entry.images) && entry.images.length > 0 && (
                          <span className="adm-daily-chip">
                            <ImageIcon size={12} /> {entry.images.length} image{entry.images.length === 1 ? "" : "s"}
                          </span>
                        )}
                        {Array.isArray(entry.videos) && entry.videos.length > 0 && (
                          <span className="adm-daily-chip">
                            <Film size={12} /> {entry.videos.length} video{entry.videos.length === 1 ? "" : "s"}
                          </span>
                        )}
                        {docHref && (
                          <a
                            href={docHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="adm-btn adm-btn-sm"
                          >
                            <FileText size={13} /> {entry.documentLabel || "Visit Document"}
                          </a>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right column: In-Net Calendar Two-Way Sync Panel */}
        <div className="adm-daily-col">
          <section className="adm-block adm-cal-panel" aria-label="In-Net Calendar sync">
            <div className="adm-objects-head">
              <h3 className="adm-block-title">
                <Link2 size={18} aria-hidden="true" /> In-Net Calendar Sync
              </h3>
              <button
                type="button"
                className="adm-btn adm-btn-sm"
                disabled={isViewer || calSyncing}
                onClick={handleSyncNow}
              >
                <RefreshCw size={14} className={calSyncing ? "adm-spin" : ""} />
                {calSyncing ? "Syncing…" : "Sync Now"}
              </button>
            </div>

            <div className="adm-cal-meta">
              <div className="adm-cal-meta-row">
                <span>Service</span>
                <a
                  href={IN_NET_CALENDAR_CONFIG.loginUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: "var(--a-accent)", fontWeight: 600 }}
                >
                  in-net-calendar.vercel.app/login <ExternalLink size={12} style={{ verticalAlign: "-1px" }} />
                </a>
              </div>
              <div className="adm-cal-meta-row">
                <span>Account</span>
                <code>{calConn.email || IN_NET_CALENDAR_CONFIG.accountEmail}</code>
              </div>
              <div className="adm-cal-meta-row">
                <span>Status</span>
                <span className={`adm-cal-status-pill ${calConn.connected ? "is-connected" : "is-offline"}`}>
                  {calConn.connected ? "Connected" : "Local / Sign in to push live"}
                </span>
              </div>
              {calConn.lastSyncedAt && (
                <div className="adm-cal-meta-row">
                  <span>Last Synced</span>
                  <small>{new Date(calConn.lastSyncedAt).toLocaleString()}</small>
                </div>
              )}
            </div>

            {calConn.connected ? (
              <div className="adm-inline" style={{ marginTop: 0 }}>
                {calConn.serverConnected ? (
                  <small style={{ opacity: 0.75, fontSize: 12.5 }}>
                    Live two-way sync is active through the server API key configured for this deployment.
                  </small>
                ) : (
                  <button
                    type="button"
                    className="adm-btn adm-btn-sm"
                    disabled={isViewer}
                    onClick={handleDisconnectCalendar}
                  >
                    <Unplug size={14} /> Disconnect Session
                  </button>
                )}
              </div>
            ) : (
              <form className="adm-cal-form" onSubmit={handleConnectCalendar} noValidate>
                <strong style={{ fontSize: 13.5 }}>Connect In-Net Calendar Account</strong>
                <div className="adm-field">
                  <label htmlFor="cal-email">Account Email</label>
                  <input
                    id="cal-email"
                    type="email"
                    value={calEmail}
                    disabled={isViewer || calConnecting}
                    onChange={(e) => setCalEmail(e.target.value)}
                  />
                </div>
                <div className="adm-field">
                  <label htmlFor="cal-pass">Password</label>
                  <input
                    id="cal-pass"
                    type="password"
                    autoComplete="current-password"
                    placeholder="In-Net Calendar password"
                    value={calPassword}
                    disabled={isViewer || calConnecting}
                    onChange={(e) => setCalPassword(e.target.value)}
                  />
                </div>
                <button
                  type="submit"
                  className="adm-btn adm-btn-primary adm-btn-sm"
                  disabled={isViewer || calConnecting}
                >
                  {calConnecting ? "Connecting…" : "Connect & Sync"}
                </button>
              </form>
            )}

            {calStatus.text && (
              <p className={calStatus.type === "err" ? "adm-err" : "adm-ok"} style={{ marginTop: 0 }} role="status">
                {calStatus.text}
              </p>
            )}

            <div className="adm-objects-head" style={{ marginTop: 4 }}>
              <strong style={{ fontSize: 14.5 }}>
                Calendar Events ({sortedEvents.length})
              </strong>
              <button
                type="button"
                className="adm-btn adm-btn-sm adm-btn-primary"
                disabled={isViewer}
                onClick={() => {
                  setEventDraft(emptyEventDraft());
                  setShowEventForm((v) => !v);
                }}
              >
                <Plus size={14} /> {showEventForm ? "Close Form" : "Create Event"}
              </button>
            </div>

            {showEventForm && (
              <form className="adm-cal-form" onSubmit={handleSaveCalendarEvent} noValidate>
                <strong style={{ fontSize: 13.5 }}>
                  {eventDraft.id ? "Edit Calendar Event" : "Create Calendar Event"}
                </strong>
                <div className="adm-field">
                  <label htmlFor="ev-title">Event Title</label>
                  <input
                    id="ev-title"
                    type="text"
                    placeholder="Sprint review, milestone release..."
                    value={eventDraft.title}
                    disabled={isViewer || savingEvent}
                    onChange={(e) => setEventDraft((ev) => ({ ...ev, title: e.target.value }))}
                  />
                </div>
                <div className="adm-daily-form-row">
                  <div className="adm-field">
                    <label htmlFor="ev-date">Date</label>
                    <input
                      id="ev-date"
                      type="date"
                      value={eventDraft.date}
                      disabled={isViewer || savingEvent}
                      onChange={(e) => setEventDraft((ev) => ({ ...ev, date: e.target.value }))}
                    />
                  </div>
                  <div className="adm-field">
                    <label htmlFor="ev-cat">Category</label>
                    <input
                      id="ev-cat"
                      type="text"
                      placeholder="Daily Log"
                      value={eventDraft.category}
                      disabled={isViewer || savingEvent}
                      onChange={(e) => setEventDraft((ev) => ({ ...ev, category: e.target.value }))}
                    />
                  </div>
                </div>
                <div className="adm-daily-form-row">
                  <div className="adm-field">
                    <label htmlFor="ev-start">Start Time</label>
                    <input
                      id="ev-start"
                      type="time"
                      value={eventDraft.startTime}
                      disabled={isViewer || savingEvent}
                      onChange={(e) => setEventDraft((ev) => ({ ...ev, startTime: e.target.value }))}
                    />
                  </div>
                  <div className="adm-field">
                    <label htmlFor="ev-end">End Time</label>
                    <input
                      id="ev-end"
                      type="time"
                      value={eventDraft.endTime}
                      disabled={isViewer || savingEvent}
                      onChange={(e) => setEventDraft((ev) => ({ ...ev, endTime: e.target.value }))}
                    />
                  </div>
                </div>
                <div className="adm-field">
                  <label htmlFor="ev-desc">Description</label>
                  <textarea
                    id="ev-desc"
                    rows={2}
                    value={eventDraft.description}
                    disabled={isViewer || savingEvent}
                    onChange={(e) => setEventDraft((ev) => ({ ...ev, description: e.target.value }))}
                  />
                </div>
                <div className="adm-inline" style={{ marginTop: 0 }}>
                  <button
                    type="submit"
                    className="adm-btn adm-btn-primary adm-btn-sm"
                    disabled={isViewer || savingEvent}
                  >
                    <Check size={14} /> {savingEvent ? "Saving…" : eventDraft.id ? "Save Changes" : "Create Event"}
                  </button>
                  <button
                    type="button"
                    className="adm-btn adm-btn-sm"
                    onClick={() => {
                      setShowEventForm(false);
                      setEventDraft(emptyEventDraft());
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {calLoading ? (
              <p className="adm-note">Loading calendar events…</p>
            ) : sortedEvents.length === 0 ? (
              <p className="adm-empty">No calendar events yet. Create an event or link one from a daily log.</p>
            ) : (
              <div className="adm-cal-events-list">
                {sortedEvents.map((ev) => (
                  <div key={ev.id} className="adm-cal-event-row">
                    <div className="adm-cal-event-head">
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                          <span className="adm-daily-date-pill">{ev.date}</span>
                          <small style={{ color: "var(--a-soft)" }}>
                            {ev.startTime || "09:00"}–{ev.endTime || "10:00"}
                          </small>
                          <span className="adm-daily-chip">
                            {ev.syncStatus === "synced" ? "Synced" : "Pending sync"}
                          </span>
                        </div>
                        <strong style={{ display: "block", marginTop: 4 }}>{ev.title}</strong>
                      </div>
                      <div className="adm-row-actions">
                        <button
                          type="button"
                          disabled={isViewer}
                          onClick={() => handleEditCalendarEvent(ev)}
                          aria-label={`Edit event ${ev.title}`}
                        >
                          <Edit3 size={13} />
                        </button>
                        <button
                          type="button"
                          className="is-danger"
                          disabled={isViewer}
                          onClick={() => handleDeleteCalendarEvent(ev.id)}
                          aria-label={`Delete event ${ev.title}`}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                    {ev.description && (
                      <p className="adm-note" style={{ fontSize: 12.5 }}>{ev.description}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {pickerKind && (
        <MediaPicker
          kind={pickerKind}
          onPick={(url) => {
            if (url && !isViewer) {
              const field = pickerKind === "video" ? "videos" : "images";
              setDraft((prev) => ({
                ...prev,
                [field]: [...prev[field], { url, name: url.split("/").pop() || pickerKind }],
              }));
            }
            setPickerKind("");
          }}
          onClose={() => setPickerKind("")}
        />
      )}
    </div>
  );
}
