import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  Briefcase,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Github,
  Globe,
  Instagram,
  Layers,
  Linkedin,
  MessageCircle,
  Package,
  Share2,
  Sparkles,
  Youtube,
} from "lucide-react";
import { useContent } from "../context/ContentContext";
import { safeUrl } from "../lib/url";
import SmartImage from "../components/SmartImage";

/** Groups entries by year, newest first. Entries with no year go last. Order inside a year is kept. */
function groupByYear(entries) {
  const map = new Map();
  for (const e of entries) {
    const key = /^\d{4}$/.test(String(e.year || "").trim()) ? String(e.year).trim() : "";
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(e);
  }
  return [...map.entries()]
    .sort(([a], [b]) => (a && b ? Number(b) - Number(a) : a ? -1 : b ? 1 : 0))
    .map(([label, items]) => ({ label, items }));
}

function SocialPlatformIcon({ platform }) {
  const p = String(platform || "").toLowerCase();
  if (p.includes("instagram")) return <Instagram size={15} />;
  if (p.includes("youtube")) return <Youtube size={15} />;
  if (p.includes("linkedin")) return <Linkedin size={15} />;
  if (p.includes("github")) return <Github size={15} />;
  if (p.includes("whatsapp")) return <MessageCircle size={15} />;
  if (p.includes("website")) return <Globe size={15} />;
  return <Share2 size={15} />;
}

/** Multi-business showcase for Startup Entrepreneurship (or any journey card with businesses). */
function BusinessesShowcase({ businesses }) {
  return (
    <section className="businesses-section" aria-label="Businesses & Ventures">
      <div className="businesses-grid">
        {businesses.map((biz, idx) => {
          const websiteUrl = safeUrl(biz.website);
          const services = Array.isArray(biz.services) ? biz.services.filter(Boolean) : [];
          const socialLinks = Array.isArray(biz.socialLinks) ? biz.socialLinks.filter((s) => s && (s.url || s.label)) : [];
          const productLinks = Array.isArray(biz.productLinks) ? biz.productLinks.filter((p) => p && (p.name || p.url)) : [];
          const extraItems = Array.isArray(biz.extraItems) ? biz.extraItems.filter((x) => x && (x.label || x.value || x.url)) : [];

          return (
            <article key={`${biz.name || "biz"}-${idx}`} className="business-card">
              <div className="business-card-head">
                <div className="business-identity">
                  {biz.logo && (
                    <div className="business-logo-wrap">
                      <SmartImage src={biz.logo} alt={biz.name || "Business logo"} label={biz.name} className="business-logo-img" />
                    </div>
                  )}
                  <div className="business-titles">
                    <div className="business-badges">
                      {biz.role && <span className="business-badge is-role">{biz.role}</span>}
                      {biz.founded && <span className="business-badge is-year">{biz.founded}</span>}
                    </div>
                    <h2 className="business-name">{biz.name || "Business Venture"}</h2>
                    {biz.subName && <p className="business-subname">{biz.subName}</p>}
                  </div>
                </div>

                {websiteUrl && (
                  <a
                    href={websiteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-primary btn-sm business-visit-btn"
                  >
                    <Globe size={15} /> Visit Website <ExternalLink size={14} />
                  </a>
                )}
              </div>

              {biz.details && <p className="business-details">{biz.details}</p>}

              {services.length > 0 && (
                <div className="business-block">
                  <h3 className="business-block-title">
                    <Briefcase size={15} /> Services Offered
                  </h3>
                  <ul className="business-services-list">
                    {services.map((srv, si) => (
                      <li key={si} className="business-service-chip">
                        <Sparkles size={12} /> {srv}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {productLinks.length > 0 && (
                <div className="business-block">
                  <h3 className="business-block-title">
                    <Package size={15} /> Products &amp; Solutions ({productLinks.length})
                  </h3>
                  <div className="business-products-grid">
                    {productLinks.map((prod, pi) => {
                      const prodUrl = safeUrl(prod.url);
                      return (
                        <div key={pi} className="business-product-item">
                          {prod.image && (
                            <div className="business-product-thumb">
                              <SmartImage src={prod.image} alt={prod.name || "Product"} label={prod.name} />
                            </div>
                          )}
                          <div className="business-product-body">
                            <div className="business-product-top">
                              <strong>{prod.name || "Product"}</strong>
                              {prod.badge && <span className="business-product-badge">{prod.badge}</span>}
                            </div>
                            {prod.description && <p>{prod.description}</p>}
                            {prodUrl && (
                              <a
                                href={prodUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="business-product-link"
                              >
                                Open Product <ExternalLink size={13} />
                              </a>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {socialLinks.length > 0 && (
                <div className="business-block">
                  <h3 className="business-block-title">
                    <Share2 size={15} /> Social Media Accounts
                  </h3>
                  <div className="business-socials-row">
                    {socialLinks.map((soc, si) => {
                      const socUrl = safeUrl(soc.url);
                      const content = (
                        <>
                          <SocialPlatformIcon platform={soc.platform} />
                          <span>
                            <strong>{soc.platform || "Social"}</strong>
                            {soc.label ? ` · ${soc.label}` : ""}
                          </span>
                          {socUrl && <ExternalLink size={12} />}
                        </>
                      );
                      return socUrl ? (
                        <a
                          key={si}
                          href={socUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="business-social-pill"
                        >
                          {content}
                        </a>
                      ) : (
                        <span key={si} className="business-social-pill is-static">
                          {content}
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}

              {extraItems.length > 0 && (
                <div className="business-block">
                  <h3 className="business-block-title">
                    <Layers size={15} /> Additional Highlights &amp; Links
                  </h3>
                  <dl className="business-extra-grid">
                    {extraItems.map((ex, xi) => {
                      const exUrl = safeUrl(ex.url);
                      return (
                        <div key={xi} className="business-extra-item">
                          <dt>{ex.label || "Detail"}</dt>
                          <dd>
                            {exUrl ? (
                              <a href={exUrl} target="_blank" rel="noopener noreferrer" className="business-extra-link">
                                {ex.value || exUrl} <ExternalLink size={13} />
                              </a>
                            ) : (
                              ex.value || "—"
                            )}
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}

/** The list on a journey page. An entry with details is an accordion; one without is a plain row. */
function Entries({ entries }) {
  const groups = groupByYear(entries);
  const showYears = groups.some((g) => g.label);
  const firstWithText = entries.find((e) => e.text)?.title;
  const [open, setOpen] = useState(firstWithText ?? null);

  return (
    <div className="entries">
      {groups.map((g, gi) => (
        <section key={g.label || "none"} className="year-group" aria-label={g.label || undefined}>
          {showYears && <h2 className="year-head">{g.label || "Other"}</h2>}
          <ul className="acc">
            {g.items.map((e, i) => {
              const id = `${gi}-${i}`;
              if (!e.text) {
                return (
                  <li key={id} className="acc-static">
                    <h3 className="acc-row">
                      <span>{e.title}</span>
                      {e.meta && <small>{e.meta}</small>}
                    </h3>
                  </li>
                );
              }
              const on = open === e.title;
              return (
                <li key={id} className={on ? "is-open" : ""}>
                  <h3>
                    <button
                      id={`acc-btn-${id}`}
                      aria-expanded={on}
                      aria-controls={`acc-panel-${id}`}
                      onClick={() => setOpen(on ? null : e.title)}
                    >
                      <span>
                        {e.title}
                        {e.meta && <small>{e.meta}</small>}
                      </span>
                      <ChevronDown size={20} className="acc-chev" />
                    </button>
                  </h3>
                  <div id={`acc-panel-${id}`} role="region" aria-labelledby={`acc-btn-${id}`} className="acc-panel">
                    <div>
                      <p>{e.text}</p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

export default function JourneyDetail() {
  const {
    content: { journey },
  } = useContent();
  const { slug } = useParams();
  const item = journey.items.find((j) => j.slug === slug);
  const [shot, setShot] = useState(0);

  useEffect(() => setShot(0), [slug]);

  if (!item) {
    return (
      <main className="container detail">
        <h1>That page does not exist</h1>
        <p className="body">The journey page you opened is not in the list.</p>
        <Link className="btn btn-primary" to="/#journey">
          Back to My journey
        </Link>
      </main>
    );
  }

  const photos = [item.cover, ...(Array.isArray(item.gallery) ? item.gallery : [])].filter(Boolean);
  const businesses = Array.isArray(item.businesses) ? item.businesses : [];
  const hasBusinesses = businesses.length > 0;
  const images = photos.length ? photos : hasBusinesses ? [] : [""];
  const entries = Array.isArray(item.entries) ? item.entries : [];

  return (
    <main className="container detail">
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link to="/">Home</Link>
        <ChevronRight size={15} />
        <Link to="/#journey">My journey</Link>
        <ChevronRight size={15} />
        <span aria-current="page">{item.title}</span>
      </nav>

      <h1 className="detail-title">{item.title}</h1>
      {(item.intro || item.summary) && <p className="lede">{item.intro || item.summary}</p>}

      {hasBusinesses && <BusinessesShowcase businesses={businesses} />}

      {(images.length > 0 || entries.length > 0) && (
        <div className={`detail-grid${images.length === 0 ? " is-single-col" : ""}`}>
          {images.length > 0 && (
            <div className="gallery">
              <div className="gallery-main">
                <SmartImage
                  key={images[shot]}
                  src={images[shot]}
                  alt={`${item.title}, photo ${shot + 1}`}
                  label={`${item.title} photo ${shot + 1}`}
                  eager
                />
              </div>
              {images.length > 1 && (
                <ul className="gallery-thumbs">
                  {images.map((src, i) => (
                    <li key={i}>
                      <button
                        className={i === shot ? "is-on" : ""}
                        onClick={() => setShot(i)}
                        aria-label={`Show photo ${i + 1}`}
                        aria-pressed={i === shot}
                      >
                        <SmartImage src={src} alt="" label={`${i + 1}`} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {entries.length > 0 ? (
            <Entries entries={entries} key={slug} />
          ) : !hasBusinesses ? (
            <p className="body">Details for this page are coming soon.</p>
          ) : null}
        </div>
      )}
    </main>
  );
}
