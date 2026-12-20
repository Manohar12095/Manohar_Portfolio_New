import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  FileText,
  Film,
  Image as ImageIcon,
  Mail,
  Search,
  Sparkles,
  Trophy,
  X,
} from "lucide-react";
import { useContent } from "../context/ContentContext";
import { loadDailyLogs, sortAndFilterDailyLogs } from "../lib/dailyLogsStore";
import {
  IN_NET_CALENDAR_CONFIG,
  fetchCalendarEvents,
  getCalendarConnectionState,
} from "../lib/inNetCalendar";
import SmartImage from "../components/SmartImage";
import VideoSurface from "../components/VideoSurface";
import { parseVideo, safeUrl } from "../lib/url";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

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
  const { content } = useContent();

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

  const [selectedDate, setSelectedDate] = useState("");
  const [sortBy, setSortBy] = useState("date-desc");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");

  const [loadingCal, setLoadingCal] = useState(true);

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

  // Close lightbox on Escape
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") {
        setLightboxImage(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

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
              <CalendarDays size={15} /> Daily Progress &amp; Calendar
            </span>
            <h1>{content?.dailyLogs?.heading || "Daily Logs & In-Net Calendar"}</h1>
            <p className="body">
              {content?.dailyLogs?.intro ||
                "Explore daily engineering logs, works, achievements, documents, and media synchronized with In-Net Calendar."}
            </p>
          </div>

          {/* In-Net Calendar Integration Card (view-only for visitors) */}
          <div className="dailylog-innet-card">
            <div className="dailylog-innet-top">
              <span className={`dailylog-conn-pill ${connection?.connected ? "is-connected" : "is-standby"}`}>
                <CheckCircle2 size={14} />
                {connection?.connected ? "In-Net Connected" : "Calendar View"}
              </span>
              <span className="dailylog-sync-tag is-synced">View Only</span>
            </div>
            <div className="dailylog-innet-email">
              Account: <strong>{connection?.email || IN_NET_CALENDAR_CONFIG.accountEmail}</strong>
            </div>
            <p className="dailylog-innet-note">
              Check the calendar for availability, then send a message to book a call. Calendar entries and
              daily logs are managed privately by the site owner.
            </p>
            <div className="dailylog-innet-actions">
              <Link
                to="/#contact"
                className="btn btn-outline btn-sm"
                title="Send a message to request or confirm a call slot"
              >
                <Mail size={14} /> Request a call
              </Link>
              <span
                className="btn btn-soft btn-sm"
                style={{ cursor: "default", opacity: 0.85 }}
                title="Visitors can view the calendar, logs, and events. Editing is restricted to the admin dashboard."
              >
                <CalendarDays size={14} /> Read-only schedule
              </span>
            </div>
          </div>
        </div>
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
              <span className="dailylog-sync-tag is-synced">View Only</span>
            </div>

            {agendaEvents.length === 0 ? (
              <div className="dailylog-empty-agenda">
                <p>
                  No calendar events {selectedDate ? "on this date" : "for this month"} yet. Events
                  synced from In-Net Calendar will appear here.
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
                  ? "No daily logs have been published yet."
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
