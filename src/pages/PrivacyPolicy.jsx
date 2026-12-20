import { Link } from "react-router-dom";
import { ArrowLeft, Mail, Shield } from "lucide-react";
import { PRIVACY_SECTIONS } from "../components/PrivacyPolicyModal";

export default function PrivacyPolicy() {
  return (
    <main className="detail container privacy-page">
      <div className="privacy-page-top">
        <Link to="/" className="certs-back-link">
          <ArrowLeft size={16} /> Back to Portfolio
        </Link>
      </div>

      <article className="privacy-page-card">
        <header className="privacy-page-header">
          <span className="certs-badge">
            <Shield size={15} /> Privacy &amp; Data Transparency
          </span>
          <h1 className="detail-title">Privacy Policy</h1>
          <p className="lede">
            How S. Manohar&apos;s portfolio handles visitor names, telemetry &amp; security logging,
            contact inquiries, and daily logs / In-Net Calendar data.
          </p>
        </header>

        <div className="privacy-sections-list is-page">
          {PRIVACY_SECTIONS.map((sec) => (
            <section key={sec.title} className="privacy-section-item">
              <h2>{sec.title}</h2>
              <p>{sec.body}</p>
            </section>
          ))}
        </div>

        <footer className="privacy-page-footer">
          <div className="privacy-contact-box">
            <Mail size={18} aria-hidden="true" />
            <span>
              Questions or deletion requests:{" "}
              <a href="mailto:manoharorignal@gmail.com">manoharorignal@gmail.com</a>
            </span>
          </div>
          <div className="privacy-page-links">
            <Link to="/terms" className="privacy-fullpage-link">
              Terms of Use
            </Link>
            <Link to="/" className="btn btn-primary btn-sm">
              Return to Portfolio
            </Link>
          </div>
        </footer>
      </article>
    </main>
  );
}
