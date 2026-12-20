import { useEffect } from "react";
import { Link } from "react-router-dom";
import { Shield, X, Mail, ExternalLink } from "lucide-react";

export const PRIVACY_SECTIONS = [
  {
    title: "1. Visitor Name Collection",
    body: "When you enter this portfolio, we ask for your display name to personalize your browsing session and maintain unique visitor session labels (for example, distinguishing concurrent visitors with similar names). Your entered name is stored locally in your browser session and logged with your portfolio visit.",
  },
  {
    title: "2. Telemetry & Security Logging",
    body: "To protect the site and understand portfolio engagement, basic diagnostic and navigation telemetry is recorded—such as pages visited, session identifiers, device viewport/platform details, and security alerts for suspicious actions (such as unauthorized tampering or automated scraping attempts).",
  },
  {
    title: "3. Contact Messages",
    body: "When you submit the Contact Me form, your name, email address, and message content are transmitted securely via AJAX to our backend message log and email delivery service so S. Manohar can respond to your inquiry.",
  },
  {
    title: "4. Daily Logs & In-Net Calendar",
    body: "The /dailylog page displays public development logs, achievements, uploaded media, and scheduled events synced with In-Net Calendar (manoharorignal@gmail.com). Calendar synchronization requests pass through our secure same-origin API route without exposing your personal browser credentials.",
  },
  {
    title: "5. Storage, Control & Contact",
    body: "You can clear your stored visitor name from browser storage at any time. For questions, privacy requests, or data removal inquiries, please contact S. Manohar at manoharorignal@gmail.com.",
  },
];

export default function PrivacyPolicyModal({ open, onClose }) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="privacy-modal-overlay"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        className="privacy-modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="privacy-modal-title"
      >
        <div className="privacy-modal-head">
          <div className="privacy-modal-title-wrap">
            <span className="privacy-modal-badge">
              <Shield size={18} aria-hidden="true" />
            </span>
            <div>
              <h2 id="privacy-modal-title">Privacy Policy</h2>
              <p className="privacy-modal-sub">S. Manohar Portfolio · Transparency &amp; Data Notice</p>
            </div>
          </div>
          <button
            type="button"
            className="privacy-modal-close"
            onClick={onClose}
            aria-label="Close privacy policy"
          >
            <X size={20} />
          </button>
        </div>

        <div className="privacy-modal-body">
          <p className="privacy-modal-intro">
            Your privacy matters. This notice explains what limited information is collected when
            you browse this portfolio, use the daily logs &amp; calendar features, or send a contact
            message.
          </p>

          <div className="privacy-sections-list">
            {PRIVACY_SECTIONS.map((sec) => (
              <section key={sec.title} className="privacy-section-item">
                <h3>{sec.title}</h3>
                <p>{sec.body}</p>
              </section>
            ))}
          </div>

          <div className="privacy-contact-box">
            <Mail size={17} aria-hidden="true" />
            <span>
              Privacy Contact:{" "}
              <a href="mailto:manoharorignal@gmail.com">manoharorignal@gmail.com</a>
            </span>
          </div>
        </div>

        <div className="privacy-modal-foot">
          <Link to="/privacy" className="privacy-fullpage-link" onClick={onClose}>
            Open full page <ExternalLink size={14} />
          </Link>
          <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
