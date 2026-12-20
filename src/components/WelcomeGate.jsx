import { useEffect, useMemo, useState } from "react";
import { useContent } from "../context/ContentContext";
import { logVisitorAction, recordVisitorLogin, setStoredVisitorName } from "../lib/telemetry";
import { toImageUrl } from "../lib/url";
import LegalModal from "./LegalModal";

const DRIVE_PRIMARY_LOGO = "https://lh3.googleusercontent.com/d/1fWnkP6jD9UjDpT_j31OX-mVbpHrYFBn2";
const DRIVE_THUMB_FALLBACK = "https://drive.google.com/thumbnail?id=1fWnkP6jD9UjDpT_j31OX-mVbpHrYFBn2&sz=w512";
const LOCAL_FALLBACK_LOGO = "/logo.png";

export default function WelcomeGate({ onEnter }) {
  const { content } = useContent();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [legalOpen, setLegalOpen] = useState("");

  const logoCandidates = useMemo(() => {
    const configured = toImageUrl(content?.site?.logo);
    const list = [configured, DRIVE_PRIMARY_LOGO, DRIVE_THUMB_FALLBACK, LOCAL_FALLBACK_LOGO].filter(Boolean);
    return Array.from(new Set(list));
  }, [content?.site?.logo]);

  const [avatarIdx, setAvatarIdx] = useState(0);
  useEffect(() => {
    setAvatarIdx(0);
  }, [logoCandidates]);

  const avatarSrc = avatarIdx < logoCandidates.length ? logoCandidates[avatarIdx] : "";

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    const trimmed = name.trim();
    if (!trimmed || trimmed.length < 2) {
      setError("Please enter your name (at least 2 characters) to explore the portfolio");
      return;
    }
    setError("");
    setSubmitting(true);
    try {
      // Wait briefly (max 2.5s safety timeout) so `<username>(2)` disambiguation resolves cleanly
      const loginResult = await Promise.race([
        recordVisitorLogin(trimmed, { forceCount: true }),
        new Promise((resolve) => setTimeout(() => resolve({ name: trimmed }), 2500)),
      ]);
      const finalName = setStoredVisitorName(loginResult?.name || trimmed);
      logVisitorAction(`Visitor unlocked portfolio with name: ${finalName}`, "login");
      onEnter(finalName);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="welcome-gate-overlay">
      <div className="welcome-gate-card">
        {/* Top-right Live status indicator */}
        <div className="welcome-gate-status" title="Site is live" aria-label="System status online">
          <span className="welcome-gate-dot" />
        </div>

        {/* Manohar Profile Avatar */}
        <div className="welcome-gate-avatar-wrap">
          {avatarSrc ? (
            <img
              src={avatarSrc}
              alt="S. Manohar"
              className="welcome-gate-avatar"
              referrerPolicy="no-referrer"
              onError={() => setAvatarIdx((i) => i + 1)}
            />
          ) : (
            <div className="welcome-gate-avatar-fallback is-visible">SM</div>
          )}
        </div>

        {/* Title & Subtitle */}
        <h1 className="welcome-gate-title">Welcome</h1>
        <p className="welcome-gate-sub">Enter your name to explore S. Manohar&apos;s portfolio</p>

        {/* Form */}
        <form onSubmit={handleSubmit} className="welcome-gate-form" autoComplete="off">
          <div className="welcome-gate-field">
            <label htmlFor="visitor-name" className="welcome-gate-label">
              Your Name
            </label>
            <input
              id="visitor-name"
              type="text"
              className="welcome-gate-input"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError("");
              }}
              placeholder="e.g. Alex Kumar"
              autoFocus
              maxLength={60}
              required
            />
          </div>

          {error && <p className="welcome-gate-err">{error}</p>}

          <button
            type="submit"
            className="welcome-gate-btn"
            disabled={name.trim().length < 2 || submitting}
          >
            {submitting ? "ENTERING..." : "ENTER PORTFOLIO →"}
          </button>
        </form>

        {/* Legal links at end of entry screen (open in modals; the site itself stays gated) */}
        <div className="welcome-gate-footer">
          <button
            type="button"
            className="welcome-gate-privacy-link"
            onClick={() => setLegalOpen("privacy")}
          >
            Privacy Policy
          </button>
          <span className="welcome-gate-legal-sep" aria-hidden="true">
            ·
          </span>
          <button
            type="button"
            className="welcome-gate-privacy-link"
            onClick={() => setLegalOpen("terms")}
          >
            Terms of Use
          </button>
        </div>
      </div>

      <LegalModal
        kind={legalOpen || "privacy"}
        open={Boolean(legalOpen)}
        onClose={() => setLegalOpen("")}
        showFullPageLink={false}
      />
    </div>
  );
}
