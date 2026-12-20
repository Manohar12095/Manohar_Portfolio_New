import { useEffect } from "react";
import { Link } from "react-router-dom";
import { FileText, Mail, Shield, X } from "lucide-react";
import { PRIVACY_SECTIONS, TERMS_SECTIONS } from "../data/legal";

const DOCS = {
  privacy: {
    title: "Privacy Policy",
    subtitle: "S. Manohar Portfolio · Transparency & Data Notice",
    intro:
      "Your privacy matters. This notice explains what limited information is collected when you browse this portfolio, use the daily logs & calendar features, or send a contact message.",
    contactLabel: "Privacy Contact:",
    fullPageHref: "/privacy",
    sections: PRIVACY_SECTIONS,
    Icon: Shield,
    closeLabel: "Close privacy policy",
  },
  terms: {
    title: "Terms of Use",
    subtitle: "S. Manohar Portfolio · Website Terms",
    intro:
      "These terms apply when you browse this portfolio, view daily logs and certificates, or get in touch through this website.",
    contactLabel: "Questions about these terms:",
    fullPageHref: "/terms",
    sections: TERMS_SECTIONS,
    Icon: FileText,
    closeLabel: "Close terms of use",
  },
};

export default function LegalModal({ kind = "privacy", open, onClose, showFullPageLink = true }) {
  const doc = DOCS[kind] || DOCS.privacy;
  const Icon = doc.Icon;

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
        aria-labelledby={`legal-modal-title-${kind}`}
      >
        <div className="privacy-modal-head">
          <div className="privacy-modal-title-wrap">
            <span className="privacy-modal-badge">
              <Icon size={18} aria-hidden="true" />
            </span>
            <div>
              <h2 id={`legal-modal-title-${kind}`}>{doc.title}</h2>
              <p className="privacy-modal-sub">{doc.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            className="privacy-modal-close"
            onClick={onClose}
            aria-label={doc.closeLabel}
          >
            <X size={20} />
          </button>
        </div>

        <div className="privacy-modal-body">
          <p className="privacy-modal-intro">{doc.intro}</p>

          <div className="privacy-sections-list">
            {doc.sections.map((sec) => (
              <section key={sec.title} className="privacy-section-item">
                <h3>{sec.title}</h3>
                <p>{sec.body}</p>
              </section>
            ))}
          </div>

          <div className="privacy-contact-box">
            <Mail size={17} aria-hidden="true" />
            <span>
              {doc.contactLabel}{" "}
              <a href="mailto:manoharorignal@gmail.com">manoharorignal@gmail.com</a>
            </span>
          </div>

          <p className="privacy-modal-more">
            See also our{" "}
            <Link to={kind === "terms" ? "/privacy" : "/terms"} onClick={onClose}>
              {kind === "terms" ? "Privacy Policy" : "Terms of Use"}
            </Link>
            .
          </p>
        </div>

        <div className="privacy-modal-foot">
          {showFullPageLink ? (
            <Link to={doc.fullPageHref} className="privacy-fullpage-link" onClick={onClose}>
              Open full page
            </Link>
          ) : (
            <span />
          )}
          <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
