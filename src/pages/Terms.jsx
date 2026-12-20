import { Link } from "react-router-dom";
import { ArrowLeft, FileText, Mail } from "lucide-react";
import { TERMS_SECTIONS } from "../data/legal";

export default function Terms() {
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
            <FileText size={15} /> Website Terms
          </span>
          <h1 className="detail-title">Terms of Use</h1>
          <p className="lede">
            The terms that apply when you browse S. Manohar&apos;s portfolio, view daily logs and
            certificates, or get in touch through this website.
          </p>
          <p className="terms-effective">Effective date: 20 December 2026</p>
        </header>

        <div className="privacy-sections-list is-page">
          {TERMS_SECTIONS.map((sec) => (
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
              Questions about these terms:{" "}
              <a href="mailto:manoharorignal@gmail.com">manoharorignal@gmail.com</a>
            </span>
          </div>
          <div className="privacy-page-links">
            <Link to="/privacy" className="privacy-fullpage-link">
              Privacy Policy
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
