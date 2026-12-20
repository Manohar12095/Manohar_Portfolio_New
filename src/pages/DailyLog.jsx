import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  ExternalLink,
  FileText,
  Film,
  Image as ImageIcon,
  Link2,
  Mail,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Trophy,
  Unlink,
  X,
} from "lucide-react";
import { useContent } from "../context/ContentContext";
import { getSupabaseClient } from "../lib/supabaseSingleton";
import { loadDailyLogs, sortAndFilterDailyLogs } from "../lib/dailyLogsStore";
import {
  IN_NET_CALENDAR_CONFIG,
  connectInNetCalendar,
  createCalendarEvent,
  deleteCalendarEvent,
  disconnectInNetCalendar,
  fetchCalendarEvents,
  getCalendarAdminState,
  getCalendarConnectionState,
  syncCalendarEvents,
  updateCalendarEvent,
} from "../lib/inNetCalendar";
import SmartImage from "../components/SmartImage";
import VideoSurface from "../components/VideoSurface";
import { parseVideo, safeUrl } from "../lib/url";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const EVENT_CATEGORIES = ["General", "Work", "Milestone", "Learning", "Meeting", "Personal"];

function toIsoDate(year, monthIndex, day) {
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function formatDisplayDate(dateStr) {
  if (!dateStr) return "";
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return dateStr;
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString(undefined, {
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function buildMonthGrid(year, monthIndex) {
  const firstDay = new Date(year, monthIndex, 1).getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < firstDay; i += 1) {
    cells.push({ empty: true, key: `pad-${i}` });
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push({
      empty: false,
      day,
      iso: toIsoDate(year, monthIndex, day),
      key: toIsoDate(year, monthIndex, day),
    });
  }
  return cells;
}

export default function DailyLog() {
  const contentCtx = useContent();
  const { content } = contentCtx;

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [currentMonth, setCurrentMonth] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  const [logs, setLogs] = useState(() => loadDailyLogs(content));
  const [events, setEvents] = useState(() =>
    Array.isArray(content?.dailyLogs?.calendarEvents) ? content.dailyLogs.calendarEvents : []
  );
  const [connection, setConnection] = useState(() => getCalendarConnectionState());
  const [canManageCalendar, setCanManageCalendar] = useState(false);

  const [selectedDate, setSelectedDate] = useState("");
  const [sortBy, setSortBy] = useState("date-desc");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");

  const [loadingCal, setLoadingCal] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState(null);

  const [eventModal, setEventModal] = useState(null);
  const [savingEvent, setSavingEvent] = useState(false);
  const [eventFormError, setEventFormError] = useState("");

  const [connectOpen, setConnectOpen] = useState(false);
  const [connectEmail, setConnectEmail] = useState(IN_NET_CALENDAR_CONFIG.accountEmail);
  const [connectPassword, setConnectPassword] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState("");

  const [lightboxImage, setLightboxImage] = useState(null);

  const monthKey = useMemo(
    () => `${currentMonth.year}-${String(currentMonth.month + 1).padStart(2, "0")}`,
    [currentMonth]
  );

  const monthTitle = useMemo(() => {
    const dt = new Date(currentMonth.year, currentMonth.month, 1);
    return dt.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  }, [currentMonth]);

  // Keep daily logs synced with ContentContext + custom events
  useEffect(() => {
    setLogs(loadDailyLogs(content));
  }, [content]);

  // Public visitors can view/sync the calendar; only signed-in admins may edit events.
  useEffect(() => {
    let alive = true;
    const refreshAdminState = async () => {
      const state = await getCalendarAdminState();
      if (alive) setCanManageCalendar(Boolean(state?.canManage));
    };
    refreshAdminState();
    let subscription = null;
    try {
      const client = getSupabaseClient();
      const res = client?.auth?.onAuthStateChange?.(() => {
        window.setTimeout(refreshAdminState, 0);
      });
      subscription = res?.data?.subscription || null;
    } catch {
      /* ignore */
    }
    return () => {
      alive = false;
      try {
        subscription?.unsubscribe?.();
      } catch {
        /* ignore */
      }
    };
  }, []);

  useEffect(() => {
    if (!canManageCalendar) setEventModal(null);
  }, [canManageCalendar]);

  useEffect(() => {
    const onLogsUpdated = (e) => {
      if (Array.isArray(e?.detail?.items)) {
        setLogs(e.detail.items);
      } else {
        setLogs(loadDailyLogs(content));
      }
    };
    const onCalUpdated = (e) => {
      if (Array.isArray(e?.detail?.events)) {
        setEvents(e.detail.events);
      }
      setConnection(getCalendarConnectionState());
    };
    window.addEventListener("portfolio:dailylogs-updated", onLogsUpdated);
    window.addEventListener("portfolio:calendar-updated", onCalUpdated);
    return () => {
      window.removeEventListener("portfolio:dailylogs-updated", onLogsUpdated);
      window.removeEventListener("portfolio:calendar-updated", onCalUpdated);
    };
  }, [content]);

  const refreshCalendar = useCallback(async () => {
    setLoadingCal(true);
    try {
      const res = await fetchCalendarEvents({ month: monthKey, content });
      if (Array.isArray(res?.events)) setEvents(res.events);
      if (res?.connection) setConnection(res.connection);
      else setConnection(getCalendarConnectionState());
    } catch {
      setConnection(getCalendarConnectionState());
    } finally {
      setLoadingCal(false);
    }
  }, [monthKey, content]);

  useEffect(() => {
    refreshCalendar();
  }, [refreshCalendar]);

  // Close modals on Escape
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") {
        setEventModal(null);
        setConnectOpen(false);
        setLightboxImage(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const handleSyncCalendar = async () => {
    if (syncing) return;
    setSyncing(true);
    setSyncNotice(null);
    try {
      const res = await syncCalendarEvents(contentCtx);
      if (Array.isArray(res?.events)) setEvents(res.events);
      if (res?.connection) setConnection(res.connection);
      setSyncNotice({
        type: "ok",
        text: `Synced ${res?.syncedCount ?? res?.events?.length ?? 0} calendar event(s) with In-Net Calendar.`,
      });
    } catch (err) {
      setSyncNotice({
        type: "error",
        text: err?.message || "Could not sync calendar right now.",
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleConnectSubmit = async (e) => {
    e.preventDefault();
    if (connecting) return;
    setConnectError("");
    setConnecting(true);
    try {
      const res = await connectInNetCalendar({
        email: connectEmail.trim() || IN_NET_CALENDAR_CONFIG.accountEmail,
        password: connectPassword,
      });
      setConnection(getCalendarConnectionState());
      if (res?.connected) {
        setConnectOpen(false);
        setConnectPassword("");
        setSyncNotice({
          type: "ok",
          text: `Connected to In-Net Calendar as ${connectEmail.trim() || IN_NET_CALENDAR_CONFIG.accountEmail}.`,
        });
        await refreshCalendar();
      } else {
        setConnectError(
          res?.message ||
            "Remote authentication requires valid In-Net Calendar credentials; local portfolio two-way sync remains active."
        );
      }
    } catch (err) {
      setConnectError(err?.message || "Connection failed.");
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = () => {
    disconnectInNetCalendar();
    setConnection(getCalendarConnectionState());
    setSyncNotice({ type: "info", text: "Disconnected remote In-Net Calendar session." });
  };

  const openCreateEvent = () => {
    if (!canManageCalendar) return;
    setEventFormError("");
    setEventModal({
      mode: "create",
      title: "",
      date: selectedDate || todayIso,
      startTime: "09:00",
      endTime: "10:00",
      category: "Work",
      description: "",
    });
  };

  const openEditEvent = (ev) => {
    if (!canManageCalendar) return;
    setEventFormError("");
    setEventModal({
      mode: "edit",
      id: ev.id,
      title: ev.title || "",
      date: ev.date || todayIso,
      startTime: ev.startTime || "09:00",
      endTime: ev.endTime || "10:00",
      category: ev.category || "Work",
      description: ev.description || "",
    });
  };

  const handleSaveEvent = async (e) => {
    e.preventDefault();
    if (!eventModal || savingEvent || !canManageCalendar) return;
    const title = eventModal.title.trim();
    if (!title) {
      setEventFormError("Please enter an event title.");
      return;
    }
    if (!eventModal.date) {
      setEventFormError("Please choose an event date.");
      return;
    }
    setEventFormError("");
    setSavingEvent(true);
    try {
      const payload = {
        title,
        date: eventModal.date,
        startTime: eventModal.startTime || "09:00",
        endTime: eventModal.endTime || "10:00",
        category: eventModal.category || "Work",
        description: eventModal.description.trim(),
      };
      if (eventModal.mode === "edit" && eventModal.id) {
        const res = await updateCalendarEvent(eventModal.id, payload, contentCtx);
        if (Array.isArray(res?.events)) setEvents(res.events);
        setSyncNotice({
          type: "ok",
          text: res?.syncedRemote
            ? `Updated "${title}" and synced to In-Net Calendar.`
            : `Updated "${title}" in portfolio calendar (ready for two-way sync).`,
        });
      } else {
        const res = await createCalendarEvent(payload, contentCtx);
        if (Array.isArray(res?.events)) setEvents(res.events);
        setSyncNotice({
          type: "ok",
          text: res?.syncedRemote
            ? `Created "${title}" and synced to In-Net Calendar.`
            : `Created "${title}" in portfolio calendar (ready for two-way sync).`,
        });
      }
      setConnection(getCalendarConnectionState());
      setEventModal(null);
    } catch (err) {
      setEventFormError(err?.message || "Could not save event.");
    } finally {
      setSavingEvent(false);
    }
  };

  const handleDeleteEvent = async (ev) => {
    if (!canManageCalendar) return;
    try {
      const res = await deleteCalendarEvent(ev.id, contentCtx);
      if (Array.isArray(res?.events)) setEvents(res.events);
      setConnection(getCalendarConnectionState());
      setSyncNotice({ type: "info", text: `Removed "${ev.title || "event"}".` });
    } catch (err) {
      setSyncNotice({ type: "error", text: err?.message || "Could not delete event." });
    }
  };

  // Map dates to counts of logs & calendar events for fast cell badge rendering
  const dayActivityMap = useMemo(() => {
    const map = new Map();
    for (const log of logs) {
      if (!log.date) continue;
      const entry = map.get(log.date) || { logs: 0, events: 0 };
      entry.logs += 1;
      map.set(log.date, entry);
    }
    for (const ev of events) {
      if (!ev.date) continue;
      const entry = map.get(ev.date) || { logs: 0, events: 0 };
      entry.events += 1;
      map.set(ev.date, entry);
    }
    return map;
  }, [logs, events]);

  const monthCells = useMemo(
    () => buildMonthGrid(currentMonth.year, currentMonth.month),
    [currentMonth]
  );

  const visibleLogs = useMemo(
    () => sortAndFilterDailyLogs(logs, { sortBy, search, date: selectedDate, filter }),
    [logs, sortBy, search, selectedDate, filter]
  );

  const agendaEvents = useMemo(() => {
    return [...events]
      .filter((ev) => {
        if (selectedDate) return ev.date === selectedDate;
        return typeof ev.date === "string" && ev.date.startsWith(monthKey);
      })
      .sort((a, b) => {
        const d = (a.date || "").localeCompare(b.date || "");
        if (d !== 0) return d;
        return (a.startTime || "").localeCompare(b.startTime || "");
      });
  }, [events, selectedDate, monthKey]);

  const goPrevMonth = () => {
    setCurrentMonth((prev) =>
      prev.month === 0 ? { year: prev.year - 1, month: 11 } : { year: prev.year, month: prev.month - 1 }
    );
  };

  const goNextMonth = () => {
    setCurrentMonth((prev) =>
      prev.month === 11 ? { year: prev.year + 1, month: 0 } : { year: prev.year, month: prev.month + 1 }
    );
  };

  const goToday = () => {
    const now = new Date();
    setCurrentMonth({ year: now.getFullYear(), month: now.getMonth() });
    setSelectedDate(todayIso);
  };

  return (
    <main className="dailylog-page container">
      {/* Header */}
      <header className="dailylog-header">
        <Link to="/" className="certs-back-link">
          <ArrowLeft size={16} /> Back to Portfolio
        </Link>

        <div className="dailylog-header-row">
          <div className="dailylog-title-area">
            <span className="certs-badge">
              <CalendarDays size={15} /> Daily Progress &amp; Two-Way Calendar Sync
            </span>
            <h1>{content?.dailyLogs?.heading || "Daily Logs & In-Net Calendar"}</h1>
            <p className="body">
              {content?.dailyLogs?.intro ||
                "Explore daily engineering logs, works, achievements, documents, and media synchronized with In-Net Calendar."}
            </p>
          </div>

          {/* In-Net Calendar Integration Card */}
          <div className="dailylog-innet-card">
            <div className="dailylog-innet-top">
              <span className={`dailylog-conn-pill ${connection?.connected ? "is-connected" : "is-standby"}`}>
                <CheckCircle2 size={14} />
                {connection?.connected ? "In-Net Connected" : "Two-Way Sync Ready"}
              </span>
              <a
                href={IN_NET_CALENDAR_CONFIG.loginUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="dailylog-innet-ext"
              >
                In-Net Calendar <ExternalLink size={13} />
              </a>
            </div>
            <div className="dailylog-innet-email">
              Account: <strong>{connection?.email || IN_NET_CALENDAR_CONFIG.accountEmail}</strong>
            </div>
            <p className="dailylog-innet-note">
              Check the calendar for availability, then send a message to book a call.
            </p>
            <div className="dailylog-innet-actions">
              <Link
                to="/#contact"
                className="btn btn-outline btn-sm"
                title="Send a message to request or confirm a call slot"
              >
                <Mail size={14} /> Request a call
              </Link>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={handleSyncCalendar}
                disabled={syncing}
              >
                <RefreshCw size={14} className={syncing ? "spin-icon" : ""} />
                {syncing ? "Syncing..." : "Sync Calendar"}
              </button>
              {connection?.connected ? (
                connection?.serverConnected ? (
                  <span
                    className="btn btn-soft btn-sm"
                    style={{ cursor: "default", opacity: 0.85 }}
                    title="Live two-way sync is managed by the server API key configured for this deployment."
                  >
                    <CheckCircle2 size={14} /> Live API Sync
                  </span>
                ) : (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={handleDisconnect}
                  >
                    <Unlink size={14} /> Disconnect
                  </button>
                )
              ) : (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => {
                    setConnectError("");
                    setConnectOpen(true);
                  }}
                >
                  <Link2 size={14} /> Connect Account
                </button>
              )}
            </div>
          </div>
        </div>

        {syncNotice && (
          <div className={`dailylog-notice is-${syncNotice.type}`} role="status">
            <span>{syncNotice.text}</span>
            <button
              type="button"
              className="dailylog-notice-close"
              onClick={() => setSyncNotice(null)}
              aria-label="Dismiss notice"
            >
              <X size={15} />
            </button>
          </div>
        )}
      </header>

      {/* Main Two-Column Layout: Calendar + Daily Records */}
      <div className="dailylog-layout">
        {/* Left/Top: Interactive Calendar & Agenda */}
        <aside className="dailylog-calendar-col" aria-label="In-Net Calendar">
          <div className="dailylog-calendar-card">
            <div className="dailylog-cal-head">
              <div className="dailylog-cal-nav">
                <button
                  type="button"
                  className="icon-btn dailylog-cal-btn"
                  onClick={goPrevMonth}
                  aria-label="Previous month"
                >
                  <ChevronLeft size={18} />
                </button>
                <h2>{monthTitle}</h2>
                <button
                  type="button"
                  className="icon-btn dailylog-cal-btn"
                  onClick={goNextMonth}
                  aria-label="Next month"
                >
                  <ChevronRight size={18} />
                </button>
              </div>
              <div className="dailylog-cal-quick">
                <button type="button" className="btn btn-soft btn-sm" onClick={goToday}>
                  Today
                </button>
                {selectedDate && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => setSelectedDate("")}
                  >
                    All Dates
                  </button>
                )}
              </div>
            </div>

            <div className="dailylog-cal-weekdays" aria-hidden="true">
              {WEEKDAYS.map((wd) => (
                <span key={wd}>{wd}</span>
              ))}
            </div>

            <div className="dailylog-cal-grid" role="grid" aria-label={monthTitle}>
              {monthCells.map((cell) => {
                if (cell.empty) {
                  return <div key={cell.key} className="dailylog-cal-pad" aria-hidden="true" />;
                }
                const activity = dayActivityMap.get(cell.iso);
                const isSelected = selectedDate === cell.iso;
                const isToday = todayIso === cell.iso;
                return (
                  <button
                    key={cell.key}
                    type="button"
                    className={`dailylog-cal-day${isSelected ? " is-selected" : ""}${
                      isToday ? " is-today" : ""
                    }${activity ? " has-activity" : ""}`}
                    onClick={() => setSelectedDate((prev) => (prev === cell.iso ? "" : cell.iso))}
                    aria-pressed={isSelected}
                    aria-label={`${formatDisplayDate(cell.iso)}${
                      activity ? `, ${activity.logs} logs, ${activity.events} events` : ""
                    }`}
                  >
                    <span className="dailylog-cal-num">{cell.day}</span>
                    {activity && (
                      <span className="dailylog-cal-dots" aria-hidden="true">
                        {activity.logs > 0 && <i className="dot-log" title={`${activity.logs} log(s)`} />}
                        {activity.events > 0 && (
                          <i className="dot-event" title={`${activity.events} event(s)`} />
                        )}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="dailylog-cal-legend">
              <span>
                <i className="dot-log" /> Daily Logs
              </span>
              <span>
                <i className="dot-event" /> Calendar Events
              </span>
            </div>
          </div>

          {/* Calendar Events Agenda */}
          <div className="dailylog-agenda-card">
            <div className="dailylog-agenda-head">
              <div>
                <h3>
                  {selectedDate ? `Schedule · ${formatDisplayDate(selectedDate)}` : `${monthTitle} Events`}
                </h3>
                <p className="muted-note">
                  {loadingCal
                    ? "Loading events..."
                    : `${agendaEvents.length} event${agendaEvents.length === 1 ? "" : "s"}`}
                </p>
              </div>
              {canManageCalendar ? (
                <button type="button" className="btn btn-primary btn-sm" onClick={openCreateEvent}>
                  <Plus size={15} /> Create Event
                </button>
              ) : (
                <span className="dailylog-sync-tag is-synced">Synced View</span>
              )}
            </div>

            {agendaEvents.length === 0 ? (
              <div className="dailylog-empty-agenda">
                <p>
                  {canManageCalendar
                    ? `No calendar events ${selectedDate ? "on this date" : "for this month"} yet. Create an event to sync with In-Net Calendar.`
                    : `No calendar events ${selectedDate ? "on this date" : "for this month"} yet. Events synced from In-Net Calendar will appear here.`}
                </p>
              </div>
            ) : (
              <ul className="dailylog-agenda-list">
                {agendaEvents.map((ev) => (
                  <li key={ev.id} className="dailylog-agenda-item">
                    <div className="dailylog-agenda-top">
                      <span className="dailylog-agenda-cat">{ev.category || "Event"}</span>
                      <span
                        className={`dailylog-sync-tag ${
                          ev.syncStatus === "synced" ? "is-synced" : "is-pending"
                        }`}
                      >
                        {ev.syncStatus === "synced" ? "Synced" : "Portfolio Synced"}
                      </span>
                    </div>
                    <h4>{ev.title}</h4>
                    <div className="dailylog-agenda-meta">
                      <span>{formatDisplayDate(ev.date)}</span>
                      {(ev.startTime || ev.endTime) && (
                        <span>
                          <Clock size={12} /> {ev.startTime || "09:00"}
                          {ev.endTime ? ` – ${ev.endTime}` : ""}
                        </span>
                      )}
                    </div>
                    {ev.description && <p className="dailylog-agenda-desc">{ev.description}</p>}
                    {canManageCalendar && (
                      <div className="dailylog-agenda-actions">
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => openEditEvent(ev)}
                        >
                          <Edit3 size={13} /> Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn-soft btn-sm dailylog-del-btn"
                          onClick={() => handleDeleteEvent(ev)}
                          aria-label={`Delete ${ev.title}`}
                        >
                          <Trash2 size={13} /> Delete
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>

        {/* Right: Daily Logs Records & Filtering */}
        <section className="dailylog-records-col" aria-label="Daily Log Records">
          <div className="dailylog-toolbar">
            <div className="certs-search-box dailylog-search">
              <Search size={17} className="certs-search-icon" aria-hidden="true" />
              <input
                type="search"
                className="certs-search-input"
                placeholder="Search daily details, works, achievements..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Search daily logs"
              />
              {search && (
                <button
                  type="button"
                  className="certs-search-clear"
                  onClick={() => setSearch("")}
                  aria-label="Clear search"
                >
                  <X size={15} />
                </button>
              )}
            </div>

            <div className="dailylog-sort-wrap">
              <label htmlFor="dailylog-sort" className="dailylog-sort-label">
                Sort:
              </label>
              <select
                id="dailylog-sort"
                className="certs-sort-select"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
              >
                <option value="date-desc">Newest Date First</option>
                <option value="date-asc">Oldest Date First</option>
                <option value="updated-desc">Recently Updated</option>
              </select>
            </div>
          </div>

          <div className="dailylog-filter-pills">
            {[
              { id: "all", label: "All" },
              { id: "achievements", label: "With Achievements" },
              { id: "media", label: "With Media" },
              { id: "document", label: "With Document" },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                className={`filter${filter === pill.id ? " is-on" : ""}`}
                onClick={() => setFilter(pill.id)}
              >
                {pill.label}
              </button>
            ))}

            {selectedDate && (
              <span className="dailylog-date-chip">
                Date: {selectedDate}
                <button
                  type="button"
                  onClick={() => setSelectedDate("")}
                  aria-label="Clear selected date"
                >
                  All Dates <X size={13} />
                </button>
              </span>
            )}
          </div>

          {visibleLogs.length === 0 ? (
            <div className="dailylog-empty-records">
              <Sparkles size={28} aria-hidden="true" />
              <h3>No matching daily logs</h3>
              <p>
                {logs.length === 0
                  ? "No daily logs have been published yet. Add entries from Admin → Daily Logs."
                  : "Try clearing the search query, quick filter, or selected calendar date."}
              </p>
              {(search || selectedDate || filter !== "all") && (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => {
                    setSearch("");
                    setSelectedDate("");
                    setFilter("all");
                  }}
                >
                  Reset Filters
                </button>
              )}
            </div>
          ) : (
            <div className="dailylog-cards-list">
              {visibleLogs.map((entry) => {
                const docUrl = safeUrl(entry.documentUrl);
                const isInternalDoc = docUrl.startsWith("/");
                return (
                  <article key={entry.id} className="dailylog-card">
                    <header className="dailylog-card-head">
                      <div className="dailylog-card-date-row">
                        <span className="dailylog-date-badge">
                          <CalendarDays size={14} aria-hidden="true" />
                          {formatDisplayDate(entry.date)}
                        </span>
                        <span className="dailylog-raw-date">{entry.date}</span>
                      </div>
                      {entry.title && <h2 className="dailylog-card-title">{entry.title}</h2>}
                    </header>

                    {entry.details && (
                      <div className="dailylog-block">
                        <h3>Daily Details</h3>
                        <p className="dailylog-details-text">{entry.details}</p>
                      </div>
                    )}

                    {Array.isArray(entry.works) && entry.works.length > 0 && (
                      <div className="dailylog-block">
                        <h3>Daily Works</h3>
                        <ul className="dailylog-bullet-list">
                          {entry.works.map((w, idx) => (
                            <li key={idx}>{w}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {Array.isArray(entry.achievements) && entry.achievements.length > 0 && (
                      <div className="dailylog-block is-achievements">
                        <h3>
                          <Trophy size={15} aria-hidden="true" /> Achievements
                        </h3>
                        <ul className="dailylog-ach-list">
                          {entry.achievements.map((ach, idx) => (
                            <li key={idx}>{ach}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {Array.isArray(entry.images) && entry.images.length > 0 && (
                      <div className="dailylog-block">
                        <h3>
                          <ImageIcon size={15} aria-hidden="true" /> Images
                        </h3>
                        <div className="dailylog-images-grid">
                          {entry.images.map((img, idx) => (
                            <button
                              key={`${img.url}-${idx}`}
                              type="button"
                              className="dailylog-image-tile"
                              onClick={() => setLightboxImage(img)}
                              aria-label={`View ${img.name || "image"}`}
                            >
                              <SmartImage
                                src={img.url}
                                alt={img.name || entry.title || "Daily log image"}
                                label={img.name || "Image"}
                                className="dailylog-tile-img"
                              />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {Array.isArray(entry.videos) && entry.videos.length > 0 && (
                      <div className="dailylog-block">
                        <h3>
                          <Film size={15} aria-hidden="true" /> Videos
                        </h3>
                        <div className="dailylog-videos-grid">
                          {entry.videos.map((vid, idx) => {
                            const parsed = parseVideo(vid.url);
                            if (!parsed) return null;
                            return (
                              <div key={`${vid.url}-${idx}`} className="dailylog-video-box">
                                {parsed.kind === "file" ? (
                                  <video
                                    className="dailylog-video-player"
                                    src={parsed.src}
                                    controls
                                    playsInline
                                    preload="metadata"
                                  />
                                ) : (
                                  <div className="dailylog-video-embed">
                                    <VideoSurface
                                      src={vid.url}
                                      autoPlay={false}
                                      controls
                                      title={vid.name || entry.title || "Daily log video"}
                                    />
                                  </div>
                                )}
                                {vid.name && <span className="dailylog-video-caption">{vid.name}</span>}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {docUrl && (
                      <footer className="dailylog-card-foot">
                        {isInternalDoc ? (
                          <Link to={docUrl} className="btn btn-primary btn-sm">
                            <FileText size={15} aria-hidden="true" /> Visit Document
                          </Link>
                        ) : (
                          <a
                            href={docUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-primary btn-sm"
                          >
                            <FileText size={15} aria-hidden="true" /> Visit Document{" "}
                            <ExternalLink size={14} aria-hidden="true" />
                          </a>
                        )}
                      </footer>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Create / Edit Calendar Event Modal */}
      {eventModal && canManageCalendar && (
        <div
          className="privacy-modal-overlay"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEventModal(null);
          }}
        >
          <div
            className="privacy-modal-card dailylog-modal-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="dailylog-event-modal-title"
          >
            <div className="privacy-modal-head">
              <div className="privacy-modal-title-wrap">
                <span className="privacy-modal-badge">
                  <CalendarDays size={18} aria-hidden="true" />
                </span>
                <div>
                  <h2 id="dailylog-event-modal-title">
                    {eventModal.mode === "edit" ? "Edit Calendar Event" : "Create Calendar Event"}
                  </h2>
                  <p className="privacy-modal-sub">
                    Two-way sync with In-Net Calendar ({IN_NET_CALENDAR_CONFIG.accountEmail})
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="privacy-modal-close"
                onClick={() => setEventModal(null)}
                aria-label="Close event dialog"
              >
                <X size={20} />
              </button>
            </div>

            <form className="dailylog-modal-form" onSubmit={handleSaveEvent}>
              <label>
                Event Title *
                <input
                  type="text"
                  required
                  value={eventModal.title}
                  onChange={(e) => setEventModal({ ...eventModal, title: e.target.value })}
                  placeholder="e.g. Portfolio Milestone Review"
                />
              </label>

              <div className="dailylog-form-row">
                <label>
                  Date *
                  <input
                    type="date"
                    required
                    value={eventModal.date}
                    onChange={(e) => setEventModal({ ...eventModal, date: e.target.value })}
                  />
                </label>

                <label>
                  Category
                  <select
                    value={eventModal.category}
                    onChange={(e) => setEventModal({ ...eventModal, category: e.target.value })}
                  >
                    {EVENT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="dailylog-form-row">
                <label>
                  Start Time
                  <input
                    type="time"
                    value={eventModal.startTime}
                    onChange={(e) => setEventModal({ ...eventModal, startTime: e.target.value })}
                  />
                </label>

                <label>
                  End Time
                  <input
                    type="time"
                    value={eventModal.endTime}
                    onChange={(e) => setEventModal({ ...eventModal, endTime: e.target.value })}
                  />
                </label>
              </div>

              <label>
                Description
                <textarea
                  rows={3}
                  value={eventModal.description}
                  onChange={(e) => setEventModal({ ...eventModal, description: e.target.value })}
                  placeholder="Notes or agenda items..."
                />
              </label>

              {eventFormError && <p className="dailylog-form-err">{eventFormError}</p>}

              <div className="dailylog-modal-actions">
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setEventModal(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary btn-sm" disabled={savingEvent}>
                  {savingEvent
                    ? "Saving..."
                    : eventModal.mode === "edit"
                    ? "Save Changes"
                    : "Create & Sync Event"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Connect In-Net Calendar Modal */}
      {connectOpen && (
        <div
          className="privacy-modal-overlay"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setConnectOpen(false);
          }}
        >
          <div
            className="privacy-modal-card dailylog-modal-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="dailylog-connect-modal-title"
          >
            <div className="privacy-modal-head">
              <div className="privacy-modal-title-wrap">
                <span className="privacy-modal-badge">
                  <Link2 size={18} aria-hidden="true" />
                </span>
                <div>
                  <h2 id="dailylog-connect-modal-title">Connect In-Net Calendar</h2>
                  <p className="privacy-modal-sub">
                    Authenticate with {IN_NET_CALENDAR_CONFIG.loginUrl}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="privacy-modal-close"
                onClick={() => setConnectOpen(false)}
                aria-label="Close connect dialog"
              >
                <X size={20} />
              </button>
            </div>

            <form className="dailylog-modal-form" onSubmit={handleConnectSubmit}>
              <label>
                In-Net Calendar Email
                <input
                  type="email"
                  required
                  value={connectEmail}
                  onChange={(e) => setConnectEmail(e.target.value)}
                />
              </label>

              <label>
                Password
                <input
                  type="password"
                  value={connectPassword}
                  onChange={(e) => setConnectPassword(e.target.value)}
                  placeholder="Enter your In-Net Calendar password"
                  required
                />
              </label>

              {connectError && <p className="dailylog-form-err">{connectError}</p>}

              <div className="dailylog-modal-actions">
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setConnectOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary btn-sm" disabled={connecting}>
                  {connecting ? "Connecting..." : "Connect Account"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Image Lightbox */}
      {lightboxImage && (
        <div
          className="privacy-modal-overlay"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLightboxImage(null);
          }}
        >
          <div className="dailylog-lightbox-card" role="dialog" aria-modal="true" aria-label="Image preview">
            <button
              type="button"
              className="dailylog-lightbox-close"
              onClick={() => setLightboxImage(null)}
              aria-label="Close image preview"
            >
              <X size={20} />
            </button>
            <SmartImage
              src={lightboxImage.url}
              alt={lightboxImage.name || "Daily log image"}
              className="dailylog-lightbox-img"
              eager
            />
            {lightboxImage.name && <p className="dailylog-lightbox-cap">{lightboxImage.name}</p>}
          </div>
        </div>
      )}
    </main>
  );
}
