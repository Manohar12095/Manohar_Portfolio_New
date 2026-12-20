import { Link } from "react-router-dom";
import { ArrowLeft, FileText, Mail } from "lucide-react";

const TERMS_SECTIONS = [
  {
    title: "1. Acceptance of Terms",
    body: "By accessing or using this portfolio website, you agree to these Terms of Use. If you do not agree with any part of these terms, please do not use the website.",
  },
  {
    title: "2. Purpose of This Website",
    body: "This website is the personal professional portfolio of S. Manohar. It presents projects, certificates, daily development logs, and ways to get in touch. Nothing on this site constitutes a binding commercial offer, professional advice, or a guarantee of any particular result.",
  },
  {
    title: "3. Acceptable Use",
    body: "You may browse the public pages and use the contact and booking features for legitimate professional inquiries. You agree not to attempt unauthorized access to admin or personal areas, interfere with the operation or security of the site, scrape or overload the service, or submit false, abusive, unlawful, or spam content.",
  },
  {
    title: "4. Intellectual Property",
    body: "Unless otherwise stated, the content on this website — including text, project write-ups, designs, graphics, logos, code samples, and media — belongs to S. Manohar or is used with permission. You may not copy, republish, or commercially exploit it without prior written consent. Third-party trademarks and linked project content remain the property of their respective owners.",
  },
  {
    title: "5. Third-Party Links & Services",
    body: "The website links to external projects, social profiles, and third-party services (including Supabase, FormSubmit, Vercel, Google Drive, Google Fonts, and In-Net Calendar). Those services are governed by their own terms and privacy policies, and S. Manohar is not responsible for their content, availability, or practices.",
  },
  {
    title: "6. Contact & Calendar Information",
    body: "Information submitted through the contact form or calendar is used to respond to your inquiry and is handled as described in the Privacy Policy. Please do not send confidential, financial, or sensitive personal information through the contact form.",
  },
  {
    title: "7. Disclaimer & Limitation of Liability",
    body: "This website and its content are provided on an \"as is\" and \"as available\" basis without warranties of any kind, to the fullest extent permitted by law. S. Manohar is not liable for any indirect, incidental, or consequential loss arising from use of the site or reliance on its content.",
  },
  {
    title: "8. Changes to These Terms",
    body: "These Terms may be updated from time to time to reflect changes to the website or applicable requirements. The updated version will be posted on this page with a revised effective date.",
  },
  {
    title: "9. Governing Law & Contact",
    body: "These Terms are governed by the laws of India, and any disputes are subject to the exclusive jurisdiction of the courts in Tamil Nadu, India. For questions about these Terms, contact S. Manohar at manoharorignal@gmail.com.",
  },
];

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
