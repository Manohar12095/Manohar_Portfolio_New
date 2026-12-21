import { useEffect, useState, useMemo } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate } from "react-router-dom";
import { 
  Lock, ArrowLeft, Plus, Image, Video, FileText, Award, Eye, EyeOff,
  Trash2, ExternalLink, ShieldCheck, ShieldAlert, Sparkles, Calendar, Heart,
  Search, Music, Edit3, X, Check, Save, File, RefreshCw, SlidersHorizontal,
  Download, FileCheck, Copy, Upload, Loader2, LogIn, LogOut
} from "lucide-react";
import { getAdapter } from "../data/store";
import { getSupabaseClient } from "../lib/supabaseSingleton";
import { startSession, endSession } from "../admin/auth";
import { toImageUrl, safeUrl } from "../lib/url";
import { recordSecurityAlert, recordVisitorLogin } from "../lib/telemetry";
import SmartImage from "../components/SmartImage";
import VideoSurface from "../components/VideoSurface";
import { uploadToCloudStorage } from "../lib/cloudStorage";
import { copyText } from "../lib/clipboard";

function extractDriveId(url) {
  if (!url) return null;
  const match = url.match(/\/d\/([a-zA-Z0-9_-]+)/) || url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  return match ? match[1] : null;
}

export default function PersonalSpace() {
  const [items, setItems] = useState([]);
  const [privateCerts, setPrivateCerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState("recent");
  const [authState, setAuthState] = useState("checking"); // 'checking' | 'login' | 'denied' | 'authorized'
  const [authEmail, setAuthEmail] = useState("");
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);

  // In-website document & note preview modal state
  const [viewingItem, setViewingItem] = useState(null);
  const [copiedText, setCopiedText] = useState(false);

  // In-place text & item editor modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [editorForm, setEditorForm] = useState({
    title: "",
    type: "text",
    category: "Personal Note",
    content: "",
    media_url: "",
  });
  const [editorBusy, setEditorBusy] = useState(false);
  const [editorMsg, setEditorMsg] = useState("");
  const [mediaUploading, setMediaUploading] = useState(false);

  const navigate = useNavigate();
  const adapter = getAdapter();
  const supabase = adapter?.supabase;
  const authorized = authState === "authorized";

  async function verifySuperUserSession(supaClient, email) {
    const clean = String(email || "").trim().toLowerCase();
    if (!clean) return false;
    if (clean === "manoharorignal@gmail.com" || clean === "pvcmanohar@gmail.com") return true;
    const { data: roleRow } = await supaClient
      .from("admin_roles")
      .select("role, is_blocked")
      .eq("email", clean)
      .maybeSingle();
    return !!roleRow && roleRow.role === "superuser" && !roleRow.is_blocked;
  }

  // Strictly verify live Supabase Auth session & Super User status (NEVER trust client passcodes)
  useEffect(() => {
    let alive = true;
    async function checkAuth() {
      const client = supabase || getSupabaseClient();
      try {
        const { data } = await client.auth.getSession();
        const sessionUser = data?.session?.user;
        if (!sessionUser?.email) {
          if (alive) {
            setAuthEmail("");
            setAuthState("login");
          }
          return;
        }
        const ok = await verifySuperUserSession(client, sessionUser.email);
        if (!alive) return;
        setAuthEmail(sessionUser.email);
        if (ok) {
          setAuthState("authorized");
        } else {
          setAuthState("denied");
          recordSecurityAlert({
            event_type: "UNAUTHORIZED_PERSONAL_ACCESS",
            severity: "critical",
            details: `Non-superuser account "${sessionUser.email}" attempted to access /personal`,
          });
        }
      } catch {
        if (alive) setAuthState("login");
      }
    }
    checkAuth();
    return () => {
      alive = false;
    };
  }, [supabase]);

  // Close modals on Escape key
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") {
        setViewingItem(null);
        setEditorOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Load private personal items and private certificates ONLY when verified as Super User
  const loadData = async () => {
    if (!authorized) {
      setLoading(false);
      return;
    }
    const client = supabase || getSupabaseClient();
    try {
      const [itemsRes, certsRes] = await Promise.all([
        client.from("personal_items").select("*").order("sort_order", { ascending: true }),
        client.from("certificates").select("*").eq("visibility", "private").order("sort_order", { ascending: true })
      ]);

      setItems(itemsRes.data || []);
      setPrivateCerts(certsRes.data || []);
      setLoading(false);
    } catch (err) {
      console.warn("Failed loading personal space data:", err);
      setLoading(false);
    }
  };

  useEffect(() => {
    if (authorized) {
      setLoading(true);
      loadData();
    }
  }, [authorized, supabase]);

  // Email + Password sign in via Supabase Auth ONLY
  const handleEmailLogin = async (e) => {
    e.preventDefault();
    if (loginBusy || !loginEmail || !loginPassword) return;
    setLoginError("");
    setLoginBusy(true);

    const cleanEmail = loginEmail.trim().toLowerCase();
    const client = supabase || getSupabaseClient();
    try {
      const { data, error } = await client.auth.signInWithPassword({
        email: cleanEmail,
        password: loginPassword,
      });
      if (error) throw error;
      if (!data?.user) throw new Error("Authentication failed.");

      const ok = await verifySuperUserSession(client, cleanEmail);
      if (!ok) {
        await client.auth.signOut();
        recordSecurityAlert({
          event_type: "UNAUTHORIZED_PERSONAL_ACCESS",
          severity: "critical",
          details: `Unauthorized user "${cleanEmail}" attempted to unlock /personal`,
        });
        throw new Error("Access denied: Only Manohar (Super User) can enter Personal Space.");
      }

      startSession();
      try {
        window.sessionStorage.setItem("portfolio.auth_email", cleanEmail);
        window.localStorage.setItem("portfolio.super_user", "true");
        window.sessionStorage.setItem("portfolio.super_user", "true");
        window.sessionStorage.setItem("portfolio.auth_role", "superuser");
      } catch {
        /* ignore */
      }
      const adminUser = cleanEmail.split("@")[0] || "manoharorignal";
      await recordVisitorLogin(adminUser, { isAdmin: true, email: cleanEmail, forceCount: true });
      setAuthEmail(cleanEmail);
      setAuthState("authorized");
      setLoginPassword("");
    } catch (err) {
      const msg = err.message || "Invalid email or password.";
      setLoginError(msg);
      recordSecurityAlert({
        event_type: "WRONG_ADMIN_PASSWORD",
        severity: "critical",
        details: `Failed Personal Space login attempt for "${cleanEmail}": ${msg}`,
      });
    } finally {
      setLoginBusy(false);
    }
  };

  const handleLockAndSignOut = async () => {
    endSession();
    // Hide private data immediately, then finish revoking the remote session.
    setViewingItem(null);
    setEditorOpen(false);
    setItems([]);
    setPrivateCerts([]);
    setAuthEmail("");
    setCopiedText(false);
    setAuthState("login");
    try {
      window.sessionStorage.removeItem("portfolio.super_user");
      window.sessionStorage.removeItem("portfolio.auth_email");
      window.sessionStorage.removeItem("portfolio.auth_role");
      window.localStorage.removeItem("portfolio.super_user");
    } catch {
      /* ignore */
    }
    try {
      if (typeof adapter?.signOut === "function") await adapter.signOut();
      if (supabase?.auth) await supabase.auth.signOut();
    } catch {
      /* ignore */
    }
  };

  // Open editor for creating a new text document or note
  const handleOpenCreateNote = () => {
    setEditingItem(null);
    setEditorForm({
      title: "",
      type: "text",
      category: "Personal Note",
      content: "",
      media_url: "",
    });
    setEditorMsg("");
    setEditorOpen(true);
  };

  // Open in-place editor for existing item
  const handleOpenEdit = (item) => {
    setEditingItem(item);
    setEditorForm({
      title: item.title || "",
      type: item.type || "text",
      category: item.category || "Personal Note",
      content: item.content || "",
      media_url: item.media_url || "",
    });
    setEditorMsg("");
    setEditorOpen(true);
  };

  // Save changes (in-place create or update)
  const handleSaveEditor = async (e) => {
    e.preventDefault();
    if (!editorForm.title.trim()) {
      setEditorMsg("Please provide a title.");
      return;
    }
    setEditorBusy(true);
    setEditorMsg("");

    const payload = {
      title: editorForm.title.trim(),
      type: editorForm.type,
      category: editorForm.category ? editorForm.category.trim() : null,
      content: editorForm.content.trim(),
      media_url: editorForm.media_url.trim(),
      updated_at: new Date().toISOString(),
    };

    try {
      if (supabase) {
        if (editingItem && editingItem.id && !editingItem.id.startsWith("p") && !editingItem.id.startsWith("local-")) {
          const { error } = await supabase.from("personal_items").update(payload).eq("id", editingItem.id);
          if (error) {
            // Defensive retry without category column if schema cache error is returned
            if (error.message && error.message.toLowerCase().includes("category")) {
              const { category, ...fallbackPayload } = payload;
              const { error: err2 } = await supabase.from("personal_items").update(fallbackPayload).eq("id", editingItem.id);
              if (err2) throw err2;
            } else {
              throw error;
            }
          }
        } else {
          const insertData = {
            ...payload,
            sort_order: items.length + 1,
            created_at: new Date().toISOString(),
          };
          const { error } = await supabase.from("personal_items").insert([insertData]);
          if (error) {
            // Defensive retry without category column if schema cache error is returned
            if (error.message && error.message.toLowerCase().includes("category")) {
              const { category, ...fallbackInsert } = insertData;
              const { error: err2 } = await supabase.from("personal_items").insert([fallbackInsert]);
              if (err2) throw err2;
            } else {
              throw error;
            }
          }
        }
      }

      // Update local state immediately
      if (editingItem) {
        setItems((prev) => prev.map((it) => (it.id === editingItem.id ? { ...it, ...payload } : it)));
      } else {
        const newItem = { id: `local-${Date.now()}`, ...payload, created_at: new Date().toISOString() };
        setItems((prev) => [newItem, ...prev]);
      }

      setEditorOpen(false);
      loadData();
    } catch (err) {
      setEditorMsg("Error saving: " + err.message);
    } finally {
      setEditorBusy(false);
    }
  };

  // Delete item
  const handleDeleteItem = async (itemId) => {
    if (!window.confirm("Are you sure you want to delete this personal item?")) return;
    try {
      if (supabase && !itemId.startsWith("local-") && !itemId.startsWith("p")) {
        await supabase.from("personal_items").delete().eq("id", itemId);
      }
      setItems((prev) => prev.filter((it) => it.id !== itemId));
    } catch (err) {
      alert("Error deleting item: " + err.message);
    }
  };

  // Helper to get sort ranking for types
  const getTypeRank = (type) => {
    const t = (type || "").toLowerCase();
    if (t === "text" || t === "note") return 1;
    if (t === "document" || t === "pdf" || t === "file") return 2;
    if (t === "photo" || t === "image") return 3;
    if (t === "audio") return 4;
    if (t === "video") return 5;
    return 6;
  };

  // Filter and sort items
  const filteredAndSortedItems = useMemo(() => {
    let list = items.filter((it) => {
      // Tab filter
      if (filter !== "all") {
        if (filter === "document") {
          if (it.type !== "document" && it.type !== "file" && it.type !== "pdf") return false;
        } else if (filter === "photo") {
          if (it.type !== "photo" && it.type !== "image") return false;
        } else if (filter === "audio") {
          if (it.type !== "audio") return false;
        } else if (filter === "video") {
          if (it.type !== "video") return false;
        } else if (filter === "text") {
          if (it.type !== "text" && it.type !== "note") return false;
        } else if (it.type !== filter) {
          return false;
        }
      }

      // Search query
      const q = search.trim().toLowerCase();
      if (q) {
        const inTitle = (it.title || "").toLowerCase().includes(q);
        const inContent = (it.content || "").toLowerCase().includes(q);
        const inCat = (it.category || "").toLowerCase().includes(q);
        const inType = (it.type || "").toLowerCase().includes(q);
        if (!inTitle && !inContent && !inCat && !inType) return false;
      }

      return true;
    });

    // Sorting
    if (sortBy === "recent") {
      list.sort((a, b) => new Date(b.updated_at || b.created_at || 0) - new Date(a.updated_at || a.created_at || 0));
    } else if (sortBy === "added") {
      list.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
    } else if (sortBy === "type") {
      list.sort((a, b) => getTypeRank(a.type) - getTypeRank(b.type));
    } else if (sortBy === "title-asc") {
      list.sort((a, b) => (a.title || "").localeCompare(b.title || ""));
    } else if (sortBy === "title-desc") {
      list.sort((a, b) => (b.title || "").localeCompare(a.title || ""));
    }

    return list;
  }, [items, filter, search, sortBy]);

  if (authState === "checking") {
    return (
      <div className="personal-gate-screen">
        <div className="personal-gate-card">
          <div className="personal-spinner" />
          <p style={{ margin: "16px 0 0" }}>Verifying secure authentication...</p>
        </div>
      </div>
    );
  }

  if (authState === "denied") {
    return (
      <div className="personal-gate-screen">
        <div className="personal-gate-card">
          <div className="personal-gate-icon" style={{ background: "rgba(239, 68, 68, 0.16)", color: "#ef4444" }}>
            <ShieldAlert size={28} />
          </div>
          <h1>Access Restricted</h1>
          <p>
            Signed in as <strong>{authEmail}</strong>. Manohar's Personal Space is strictly locked to the Owner (Super User) account only.
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            <button type="button" className="btn btn-primary btn-block" onClick={handleLockAndSignOut}>
              <LogOut size={16} /> Sign Out &amp; Sign In with Owner Email
            </button>
            <Link to="/" className="btn btn-outline btn-block">
              ← Return to Public Portfolio
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!authorized) {
    return (
      <div className="personal-gate-screen">
        <div className="personal-gate-card">
          <div className="personal-gate-icon">
            <Lock size={28} />
          </div>
          <h1>Personal Sanctuary</h1>
          <p>
            This private vault is protected by Supabase Database Authentication. Only Manohar can enter using authorized Email ID and Password.
          </p>

          <form onSubmit={handleEmailLogin} className="personal-gate-form" autoComplete="off">
            <label htmlFor="ps-email">Email Address</label>
            <input
              id="ps-email"
              type="email"
              required
              placeholder="Enter authorized email..."
              value={loginEmail}
              onChange={(e) => { setLoginEmail(e.target.value); setLoginError(""); }}
              autoFocus
              autoComplete="email"
            />

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
              <label htmlFor="ps-password" style={{ marginBottom: 0 }}>Password</label>
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                style={{
                  background: "none",
                  border: "none",
                  color: "var(--ink-soft)",
                  fontSize: "12px",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px",
                  padding: 0
                }}
              >
                {showPassword ? <EyeOff size={13} /> : <Eye size={13} />}
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
            <input
              id="ps-password"
              type={showPassword ? "text" : "password"}
              required
              placeholder="Enter your password..."
              value={loginPassword}
              onChange={(e) => { setLoginPassword(e.target.value); setLoginError(""); }}
              autoComplete="current-password"
            />

            {loginError && <p className="personal-gate-error">{loginError}</p>}

            <button
              type="submit"
              className="btn btn-primary btn-block"
              disabled={loginBusy || !loginEmail.trim() || !loginPassword}
            >
              <LogIn size={16} />
              {loginBusy ? "Verifying Credentials..." : "Sign In to Personal Space"}
            </button>
          </form>

          <div className="personal-gate-links">
            <Link to="/admin" className="personal-gate-link">
              Open Admin Dashboard →
            </Link>
            <br />
            <Link to="/" className="personal-gate-link personal-gate-subtle">
              ← Return to Public Portfolio
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="personal-space-page">
      <div className="container">
        {/* Top Header */}
        <header className="personal-header">
          <div className="personal-nav-row">
            <Link to="/" className="personal-back-btn">
              <ArrowLeft size={16} /> Return to Portfolio
            </Link>
            <div className="personal-nav-actions" style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={handleOpenCreateNote}
                style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
              >
                <Plus size={15} /> New Note / Text
              </button>
              <Link to="/admin#personal" className="btn btn-outline btn-sm">
                Manage in Admin ↗
              </Link>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={handleLockAndSignOut}
                title="Lock and sign out of Personal Space"
              >
                <Lock size={14} /> Lock
              </button>
            </div>
          </div>

          <div className="personal-hero">
            <div className="personal-pill">
              <Sparkles size={15} /> Private Personal Area
            </div>
            <h1>Manohar's Personal Space</h1>
            <p>
              An exclusive vault for private milestones, reflections, text notes, audio recordings, documents, and private credentials.
            </p>
          </div>
        </header>

        {/* Toolbar: Search & Sort Controls */}
        <div className="personal-toolbar" style={{
          display: "flex",
          gap: "14px",
          alignItems: "center",
          flexWrap: "wrap",
          margin: "24px 0 16px",
          padding: "16px 20px",
          background: "var(--surface)",
          border: "1px solid var(--border)",
          borderRadius: "var(--r-lg)",
          boxShadow: "var(--shadow-sm)"
        }}>
          {/* Search Box */}
          <div style={{ flex: "1 1 260px", position: "relative", display: "flex", alignItems: "center" }}>
            <Search size={17} style={{ position: "absolute", left: "12px", color: "var(--ink-soft)" }} />
            <input
              id="personal-search"
              name="personal-search"
              type="text"
              aria-label="Search personal items"
              placeholder="Search files, notes, documents, audios by title or text..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{
                width: "100%",
                padding: "9px 34px 9px 36px",
                borderRadius: "8px",
                border: "1px solid var(--border)",
                background: "var(--bg)",
                color: "var(--ink)",
                fontSize: "14px"
              }}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                style={{ position: "absolute", right: "10px", background: "none", border: "none", cursor: "pointer", color: "var(--ink-soft)" }}
              >
                <X size={15} />
              </button>
            )}
          </div>

          {/* Sort By Dropdown */}
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <SlidersHorizontal size={16} color="var(--ink-soft)" />
            <span style={{ fontSize: "13px", color: "var(--ink-soft)", fontWeight: 600 }}>Sort by:</span>
            <select
              id="personal-sort"
              name="personal-sort"
              aria-label="Sort personal items"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              style={{
                padding: "8px 14px",
                borderRadius: "8px",
                border: "1px solid var(--border)",
                background: "var(--bg)",
                color: "var(--ink)",
                fontSize: "13.5px",
                fontWeight: 600,
                cursor: "pointer"
              }}
            >
              <option value="recent">Recently Modified</option>
              <option value="added">Date Added (Newest)</option>
              <option value="type">Type (Text &gt; Docs &gt; Media)</option>
              <option value="title-asc">Title (A → Z)</option>
              <option value="title-desc">Title (Z → A)</option>
            </select>
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="personal-tabs">
          <button
            type="button"
            className={`personal-tab ${filter === "all" ? "is-active" : ""}`}
            onClick={() => setFilter("all")}
          >
            All Items ({items.length + privateCerts.length})
          </button>
          <button
            type="button"
            className={`personal-tab ${filter === "text" ? "is-active" : ""}`}
            onClick={() => setFilter("text")}
          >
            <FileText size={15} /> Notes &amp; Text ({items.filter(i => i.type === "text" || i.type === "note").length})
          </button>
          <button
            type="button"
            className={`personal-tab ${filter === "document" ? "is-active" : ""}`}
            onClick={() => setFilter("document")}
          >
            <Award size={15} /> Documents &amp; Marksheets ({items.filter(i => i.type === "document" || i.type === "file" || i.type === "pdf").length})
          </button>
          <button
            type="button"
            className={`personal-tab ${filter === "photo" ? "is-active" : ""}`}
            onClick={() => setFilter("photo")}
          >
            <Image size={15} /> Photos ({items.filter(i => i.type === "photo" || i.type === "image").length})
          </button>
          <button
            type="button"
            className={`personal-tab ${filter === "audio" ? "is-active" : ""}`}
            onClick={() => setFilter("audio")}
          >
            <Music size={15} /> Audios ({items.filter(i => i.type === "audio").length})
          </button>
          <button
            type="button"
            className={`personal-tab ${filter === "video" ? "is-active" : ""}`}
            onClick={() => setFilter("video")}
          >
            <Video size={15} /> Videos ({items.filter(i => i.type === "video").length})
          </button>
        </div>

        {/* Content Grid */}
        {loading ? (
          <div className="personal-loading">
            <div className="personal-spinner" />
            <p>Unlocking your personal space...</p>
          </div>
        ) : (
          <div className="personal-grid">
            {/* Private Certificates Section */}
            {(filter === "all" || filter === "certs") && !search && privateCerts.length > 0 && (
              <div className="personal-section-certs" style={{ gridColumn: "1 / -1", marginBottom: "16px" }}>
                <h2 className="personal-section-title">
                  <Award size={20} /> Private &amp; Confidential Credentials ({privateCerts.length})
                </h2>
                <div className="personal-certs-grid">
                  {privateCerts.map((cert) => (
                    <div 
                      key={cert.id} 
                      className="personal-card personal-cert-card"
                      onClick={() => setViewingItem({
                        ...cert,
                        type: "document",
                        media_url: cert.file_url || cert.image_url
                      })}
                      style={{ cursor: "pointer" }}
                    >
                      <div className="personal-cert-media" style={{ position: "relative" }}>
                        <SmartImage src={cert.image_url} alt={cert.title} className="personal-cert-img" />
                        <div className="personal-preview-overlay">
                          <Eye size={18} /> Click to View Document
                        </div>
                      </div>
                      <div className="personal-card-body">
                        <div className="personal-badge-row">
                          <span className="personal-badge">{cert.category || "Personal"}</span>
                          <span className="personal-badge personal-badge-secret">Confidential</span>
                        </div>
                        <h3>{cert.title}</h3>
                        {cert.description && <p>{cert.description}</p>}
                        <div style={{ display: "flex", gap: "8px", marginTop: "12px" }}>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            style={{ flex: 1, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "6px" }}
                            onClick={(e) => {
                              e.stopPropagation();
                              setViewingItem({
                                ...cert,
                                type: "document",
                                media_url: cert.file_url || cert.image_url
                              });
                            }}
                          >
                            <Eye size={14} /> View in Website
                          </button>
                          {cert.file_url && (
                            <a 
                              href={cert.file_url} 
                              target="_blank" 
                              rel="noopener noreferrer" 
                              className="btn btn-outline btn-sm"
                              onClick={(e) => e.stopPropagation()}
                              download
                              title="Download original file"
                            >
                              <Download size={14} />
                            </a>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Empty State */}
            {filteredAndSortedItems.length === 0 && (
              <div style={{ gridColumn: "1 / -1", textAlign: "center", padding: "60px 20px", color: "var(--ink-soft)" }}>
                <FileText size={36} style={{ margin: "0 auto 12px", opacity: 0.5 }} />
                <h3>No items match your filter</h3>
                <p>Try searching for a different keyword or create a new text note.</p>
                <button type="button" className="btn btn-primary btn-sm" onClick={handleOpenCreateNote} style={{ marginTop: "12px" }}>
                  <Plus size={14} /> Create Text Note
                </button>
              </div>
            )}

            {/* Personal Items Cards */}
            {filteredAndSortedItems.map((item) => {
              const isText = item.type === "text" || item.type === "note";
              const isAudio = item.type === "audio" || (item.media_url && /\.(mp3|wav|ogg|m4a|aac)(\?.*)?$/i.test(item.media_url));
              const isVideo = item.type === "video";
              const isPhoto = item.type === "photo" || item.type === "image";
              const isDoc = item.type === "document" || item.type === "file" || item.type === "pdf";
              const driveId = extractDriveId(item.media_url) || item.file_id;

              return (
                <div key={item.id} className={`personal-card personal-card-${item.type || "text"}`}>
                  {/* Document / PDF Embedded Visual Preview Frame */}
                  {isDoc && (
                    <div
                      className="personal-card-media"
                      onClick={() => setViewingItem(item)}
                      style={{
                        cursor: "pointer",
                        position: "relative",
                        height: "200px",
                        background: "radial-gradient(circle at 50% 50%, #1e293b 0%, #0f172a 100%)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        overflow: "hidden",
                        borderBottom: "1px solid var(--border)"
                      }}
                      title="Click to view full PDF document in website"
                    >
                      {driveId ? (
                        <img
                          src={`https://drive.google.com/thumbnail?id=${driveId}&sz=w800`}
                          alt={item.title}
                          loading="lazy"
                          style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                          onError={(e) => {
                            e.target.style.display = "none";
                          }}
                        />
                      ) : null}
                      <div className="personal-doc-center-badge" style={{ position: "absolute", display: "flex", flexDirection: "column", alignItems: "center", gap: "6px", pointerEvents: "none" }}>
                        <div style={{ width: "42px", height: "42px", borderRadius: "10px", background: "rgba(245, 158, 11, 0.2)", display: "grid", placeItems: "center", color: "#f59e0b" }}>
                          <FileText size={22} />
                        </div>
                      </div>
                      <div className="personal-preview-overlay">
                        <Eye size={18} /> Click to View Document
                      </div>
                    </div>
                  )}

                  {/* Text Note Formatted Preview Frame */}
                  {isText && (
                    <div
                      className="personal-card-media"
                      onClick={() => setViewingItem(item)}
                      style={{
                        cursor: "pointer",
                        position: "relative",
                        minHeight: "150px",
                        maxHeight: "200px",
                        padding: "16px",
                        background: "rgba(255, 255, 255, 0.03)",
                        display: "flex",
                        flexDirection: "column",
                        borderBottom: "1px solid var(--border)",
                        overflow: "hidden"
                      }}
                      title="Click to read full note in website"
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: "6px", color: "var(--accent)", fontSize: "11.5px", fontWeight: 700, marginBottom: "8px" }}>
                        <FileText size={14} /> Text Note Document
                      </div>
                      <pre style={{
                        margin: 0,
                        fontSize: "13px",
                        color: "var(--ink)",
                        fontFamily: "var(--font-mono, monospace)",
                        whiteSpace: "pre-wrap",
                        wordBreak: "break-word",
                        lineHeight: "1.5"
                      }}>
                        {item.content || "Empty note content"}
                      </pre>
                      <div className="personal-preview-overlay">
                        <Eye size={18} /> Click to Read Note
                      </div>
                    </div>
                  )}

                  {/* Photo Preview Frame */}
                  {isPhoto && item.media_url && (
                    <div 
                      className="personal-card-media"
                      onClick={() => setViewingItem(item)}
                      style={{ cursor: "pointer", position: "relative" }}
                    >
                      <SmartImage src={item.media_url} alt={item.title} className="personal-media-img" />
                      <div className="personal-preview-overlay">
                        <Eye size={18} /> Click to View Image
                      </div>
                    </div>
                  )}

                  {/* Video Preview */}
                  {isVideo && item.media_url && (
                    <div className="personal-card-media">
                      <VideoSurface src={item.media_url} controls loop muted={false} title={item.title} />
                    </div>
                  )}

                  {/* Body */}
                  <div className="personal-card-body">
                    <div className="personal-card-meta">
                      <span className="personal-type-label">
                        {isText && <FileText size={14} />}
                        {isPhoto && <Image size={14} />}
                        {isAudio && <Music size={14} />}
                        {isVideo && <Video size={14} />}
                        {isDoc && <Award size={14} />}
                        {(item.category || item.type || "NOTE").toUpperCase()}
                      </span>
                      <span className="personal-date">
                        {item.updated_at ? `Edited ${new Date(item.updated_at).toLocaleDateString()}` : new Date(item.created_at || Date.now()).toLocaleDateString()}
                      </span>
                    </div>

                    {item.title && <h3 className="personal-card-title">{item.title}</h3>}

                    {/* Content Snippet */}
                    {item.content && (
                      <p className="personal-card-text" style={{
                        background: isText ? "rgba(0,0,0,0.02)" : "transparent",
                        padding: isText ? "8px 10px" : "0",
                        borderRadius: "6px",
                        borderLeft: isText ? "3px solid var(--accent)" : "none",
                        fontSize: "13.5px"
                      }}>
                        {item.content}
                      </p>
                    )}

                    {/* Audio Player */}
                    {isAudio && item.media_url && (
                      <div style={{ marginTop: "12px" }}>
                        <audio controls src={item.media_url} style={{ width: "100%", outline: "none" }} />
                      </div>
                    )}

                    {/* In-Website Preview & Download Buttons */}
                    <div style={{ display: "flex", gap: "8px", marginTop: "14px" }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => setViewingItem(item)}
                        style={{ flex: 1, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "6px" }}
                        title="View or read directly in the website"
                      >
                        <Eye size={14} /> {isText ? "Read Note in Website" : isDoc ? "View Document in Website" : isPhoto ? "View Full Image" : "Preview in Website"}
                      </button>

                      {safeUrl(item.media_url) && (
                        <a
                          href={safeUrl(item.media_url)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-outline btn-sm"
                          title="Download or open original source"
                          download
                        >
                          <Download size={14} />
                        </a>
                      )}
                    </div>

                    {/* In-Place Actions: Edit & Delete */}
                    <div style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      marginTop: "14px",
                      paddingTop: "12px",
                      borderTop: "1px solid var(--border)"
                    }}>
                      <button
                        type="button"
                        onClick={() => handleOpenEdit(item)}
                        className="btn btn-outline btn-xs"
                        style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}
                        title="Edit text content and details in-place"
                      >
                        <Edit3 size={13} /> Edit Note / Content
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteItem(item.id)}
                        className="btn btn-xs"
                        style={{ color: "#ef4444", background: "none", border: "none", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: "4px" }}
                        title="Delete item"
                      >
                        <Trash2 size={13} /> Delete
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ==========================================================================
            IN-WEBSITE DOCUMENT & TEXT VIEWER MODAL
            ========================================================================== */}
        {viewingItem && createPortal(
          <div className="personal-viewer-overlay" onClick={() => setViewingItem(null)}>
            <div className="personal-viewer-card" onClick={(e) => e.stopPropagation()}>
              <div className="personal-viewer-head">
                <div className="personal-viewer-title-row">
                  <span className="personal-viewer-badge">
                    {viewingItem.type === "text" ? <FileText size={15} /> : <Award size={15} />}
                    {(viewingItem.category || viewingItem.type || "DOCUMENT").toUpperCase()}
                  </span>
                  <h3 title={viewingItem.title}>{viewingItem.title}</h3>
                </div>

                <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                  {/* Copy Text Button for Text Items */}
                  {(viewingItem.type === "text" || viewingItem.type === "note") && (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={async () => {
                        const ok = await copyText(viewingItem.content || "");
                        if (!ok) return;
                        setCopiedText(true);
                        setTimeout(() => setCopiedText(false), 2000);
                      }}
                      style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}
                    >
                      {copiedText ? <Check size={14} color="#10b981" /> : <Copy size={14} />}
                      {copiedText ? "Copied" : "Copy Content"}
                    </button>
                  )}

                  {/* Edit Text Button */}
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      const target = viewingItem;
                      setViewingItem(null);
                      handleOpenEdit(target);
                    }}
                    style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}
                  >
                    <Edit3 size={14} /> Edit
                  </button>

                  {/* Download Original File */}
                  {viewingItem.media_url && (
                    <a
                      href={viewingItem.media_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-primary btn-sm"
                      download
                      style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}
                    >
                      <Download size={14} /> Download File
                    </a>
                  )}

                  {/* Close Viewer */}
                  <button
                    type="button"
                    className="personal-viewer-close"
                    onClick={() => setViewingItem(null)}
                    title="Close viewer (Esc)"
                  >
                    <X size={20} />
                  </button>
                </div>
              </div>

              <div className="personal-viewer-body">
                {/* 1. Document / PDF View: Interactive Google Drive Frame */}
                {(viewingItem.type === "document" || viewingItem.type === "file" || viewingItem.type === "pdf") && (() => {
                  const driveId = extractDriveId(viewingItem.media_url) || viewingItem.file_id;
                  if (driveId) {
                    return (
                      <iframe
                        src={`https://drive.google.com/file/d/${driveId}/preview`}
                        title={viewingItem.title}
                        className="personal-viewer-iframe"
                        allow="autoplay"
                      />
                    );
                  }
                  if (viewingItem.media_url) {
                    return (
                      <iframe
                        src={viewingItem.media_url}
                        title={viewingItem.title}
                        className="personal-viewer-iframe"
                      />
                    );
                  }
                  return (
                    <div style={{ textAlign: "center", color: "var(--ink-soft)" }}>
                      <FileText size={48} style={{ opacity: 0.5, margin: "0 auto 12px" }} />
                      <p>No document URL attached.</p>
                    </div>
                  );
                })()}

                {/* 2. Text Document / Note View */}
                {(viewingItem.type === "text" || viewingItem.type === "note") && (
                  <div className="personal-viewer-text-box">
                    <pre className="personal-viewer-pre">
                      {viewingItem.content || "Empty text note"}
                    </pre>
                  </div>
                )}

                {/* 3. Photo / Image View */}
                {(viewingItem.type === "photo" || viewingItem.type === "image") && (
                  <div className="personal-viewer-img-wrap">
                    <img src={toImageUrl(viewingItem.media_url)} alt={viewingItem.title} className="personal-viewer-img" />
                  </div>
                )}

                {/* 4. Video View (supports Drive, YouTube, and direct MP4/WebM) */}
                {viewingItem.type === "video" && (
                  <div className="personal-viewer-video-wrap" style={{ position: "relative", minHeight: "420px", width: "100%" }}>
                    <VideoSurface src={viewingItem.media_url} controls autoPlay title={viewingItem.title} />
                  </div>
                )}

                {/* 5. Audio View */}
                {viewingItem.type === "audio" && (
                  <div className="personal-viewer-audio-wrap">
                    <Music size={54} color="var(--accent)" />
                    <h4 style={{ margin: "0 0 12px" }}>{viewingItem.title}</h4>
                    <audio src={viewingItem.media_url} controls autoPlay style={{ width: "100%", maxWidth: "480px" }} />
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

        {/* ==========================================================================
            IN-PLACE TEXT & ITEM EDITOR MODAL
            ========================================================================== */}
        {editorOpen && createPortal(
          <div className="adm-modal-overlay" style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.8)",
            backdropFilter: "blur(8px)",
            WebkitBackdropFilter: "blur(8px)",
            display: "grid",
            placeItems: "center",
            zIndex: 999999,
            padding: "20px"
          }} onClick={() => setEditorOpen(false)}>
            <div className="adm-modal-card" style={{
              background: "var(--surface)",
              color: "var(--ink)",
              maxWidth: "680px",
              width: "100%",
              borderRadius: "16px",
              border: "1px solid var(--border)",
              boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.7)",
              overflow: "hidden",
              position: "relative",
              zIndex: 1000000
            }} onClick={(e) => e.stopPropagation()}>
              <div style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "18px 24px",
                borderBottom: "1px solid var(--border)"
              }}>
                <h3 style={{ margin: 0, fontSize: "1.2rem", display: "flex", alignItems: "center", gap: "8px" }}>
                  <Edit3 size={18} color="var(--accent)" />
                  {editingItem ? "Edit Note / Text Document" : "Create New Note / Document"}
                </h3>
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  style={{ background: "none", border: "none", cursor: "pointer", color: "var(--ink-soft)" }}
                >
                  <X size={20} />
                </button>
              </div>

              <form onSubmit={handleSaveEditor} style={{ padding: "24px", display: "grid", gap: "16px" }}>
                {editorMsg && (
                  <div style={{ padding: "10px 14px", background: "#fee2e2", color: "#b91c1c", borderRadius: "8px", fontSize: "13.5px" }}>
                    {editorMsg}
                  </div>
                )}

                <div>
                  <label style={{ display: "block", fontSize: "13px", fontWeight: 700, marginBottom: "6px" }}>
                    Title *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. My Personal Note, Project Architecture Blueprint, etc."
                    value={editorForm.title}
                    onChange={(e) => setEditorForm({ ...editorForm, title: e.target.value })}
                    style={{
                      width: "100%",
                      padding: "10px 14px",
                      borderRadius: "8px",
                      border: "1px solid var(--border)",
                      background: "var(--bg)",
                      color: "var(--ink)",
                      fontSize: "14.5px"
                    }}
                  />
                </div>

                <div className="personal-editor-two-col">
                  <div>
                    <label style={{ display: "block", fontSize: "13px", fontWeight: 700, marginBottom: "6px" }}>
                      Item Type
                    </label>
                    <select
                      value={editorForm.type}
                      onChange={(e) => setEditorForm({ ...editorForm, type: e.target.value })}
                      style={{
                        width: "100%",
                        padding: "10px 14px",
                        borderRadius: "8px",
                        border: "1px solid var(--border)",
                        background: "var(--bg)",
                        color: "var(--ink)",
                        fontSize: "14px"
                      }}
                    >
                      <option value="text">📝 Text / Note / Markdown</option>
                      <option value="document">📄 Document / PDF</option>
                      <option value="photo">🖼️ Image / Photo</option>
                      <option value="audio">🎵 Audio Track / Recording</option>
                      <option value="video">🎬 Video Clip</option>
                    </select>
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "13px", fontWeight: 700, marginBottom: "6px" }}>
                      Category / Tag
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Notes, Reflection, Identity, Audio"
                      value={editorForm.category}
                      onChange={(e) => setEditorForm({ ...editorForm, category: e.target.value })}
                      style={{
                        width: "100%",
                        padding: "10px 14px",
                        borderRadius: "8px",
                        border: "1px solid var(--border)",
                        background: "var(--bg)",
                        color: "var(--ink)",
                        fontSize: "14px"
                      }}
                    />
                  </div>
                </div>

                {/* Text Content Editor (Monospace & Comfortable) */}
                <div>
                  <label style={{ display: "block", fontSize: "13px", fontWeight: 700, marginBottom: "6px" }}>
                    Text Content / Notes
                  </label>
                  <textarea
                    rows={8}
                    placeholder="Type or paste your text, notes, reflections, or document body here..."
                    value={editorForm.content}
                    onChange={(e) => setEditorForm({ ...editorForm, content: e.target.value })}
                    style={{
                      width: "100%",
                      padding: "12px 14px",
                      borderRadius: "8px",
                      border: "1px solid var(--border)",
                      background: "var(--bg)",
                      color: "var(--ink)",
                      fontSize: "14px",
                      lineHeight: "1.6",
                      fontFamily: "var(--font-mono, monospace)",
                      resize: "vertical"
                    }}
                  />
                </div>

                {/* Optional Media Link */}
                <div>
                  <label style={{ display: "block", fontSize: "13px", fontWeight: 700, marginBottom: "6px" }}>
                    Media / File Link (Optional - Google Drive link, direct URL, or upload from computer)
                  </label>
                  <div style={{ display: "flex", gap: "8px" }}>
                    <input
                      type="text"
                      placeholder="https://drive.google.com/file/d/... or direct media link"
                      value={editorForm.media_url}
                      onChange={(e) => setEditorForm({ ...editorForm, media_url: e.target.value })}
                      style={{
                        flex: 1,
                        padding: "10px 14px",
                        borderRadius: "8px",
                        border: "1px solid var(--border)",
                        background: "var(--bg)",
                        color: "var(--ink)",
                        fontSize: "13.5px"
                      }}
                    />
                    <label
                      className="btn btn-outline btn-sm"
                      style={{ cursor: mediaUploading ? "not-allowed" : "pointer", display: "inline-flex", alignItems: "center", gap: "6px", whiteSpace: "nowrap" }}
                    >
                      {mediaUploading ? <Loader2 size={14} className="adm-spin" /> : <Upload size={14} />}
                      {mediaUploading ? "Uploading…" : "Upload File"}
                      <input
                        type="file"
                        hidden
                        disabled={mediaUploading}
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          setMediaUploading(true);
                          try {
                            const res = await uploadToCloudStorage(file, "personal");
                            if (res?.url) {
                              setEditorForm((prev) => ({
                                ...prev,
                                media_url: res.url,
                                title: prev.title || file.name.replace(/\.[^/.]+$/, "")
                              }));
                            }
                          } catch (err) {
                            alert("Upload error: " + err.message);
                          } finally {
                            setMediaUploading(false);
                            e.target.value = "";
                          }
                        }}
                      />
                    </label>
                  </div>
                </div>

                <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "10px" }}>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => setEditorOpen(false)}
                    disabled={editorBusy}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn btn-primary btn-sm"
                    disabled={editorBusy}
                    style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
                  >
                    <Save size={15} />
                    {editorBusy ? "Saving..." : editingItem ? "Save Changes" : "Create Note"}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
      </div>
    </div>
  );
}
