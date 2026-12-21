import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { useContent } from "../context/ContentContext";
import { cleanLink, toImageUrl } from "../lib/url";

function upsertMeta(attr, key, content) {
  if (typeof document === "undefined" || !content) return;
  let el = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function upsertLink(rel, href) {
  if (typeof document === "undefined" || !href) return;
  let el = document.head.querySelector(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement("link");
    el.setAttribute("rel", rel);
    document.head.appendChild(el);
  }
  el.setAttribute("href", href);
}

/**
 * Dynamic Built-In SEO Engine:
 * - Syncs route-specific <title>, meta description, canonical URL, Open Graph, and Twitter tags
 * - Enforces noindex/nofollow on private routes (/admin, /personal)
 * - Injects live JSON-LD Schema.org graph (Person, WebSite, CreativeWork projects, Startup organizations, WebPage)
 */
export default function SEOHead() {
  const { pathname } = useLocation();
  const { content } = useContent();

  useEffect(() => {
    const site = content?.site || {};
    const hero = content?.hero || {};
    const settings = content?.settings || {};
    const socials = content?.socials || {};
    const journeyItems = content?.journey?.items || [];
    const skillGroups = content?.skillGroups || [];
    const projects = content?.projects?.items || [];

    const configuredSiteUrl = cleanLink(import.meta.env.VITE_SITE_URL);
    const contentSiteUrl = cleanLink(site.url);
    const baseUrl = (
      configuredSiteUrl ||
      contentSiteUrl ||
      window.location.origin ||
      "https://manoharportfolio-zeta.vercel.app"
    ).replace(/\/+$/, "");
    const personName = site.name || "S. Manohar";
    const routePath = pathname !== "/" ? pathname.replace(/\/+$/, "") || "/" : "/";
    const isAdminRoute = routePath === "/admin" || routePath.startsWith("/admin/");
    const isPersonalRoute = routePath === "/personal";
    const isPrivate = isAdminRoute || isPersonalRoute;

    // Determine route-specific title, description & canonical URL
    let pageTitle = settings.seoTitle || `${personName} — ${site.role || "Full-Stack & Mobile Developer"}`;
    let pageDesc =
      settings.seoDescription ||
      hero.intro ||
      `${personName} builds full-stack web apps, Flutter & Kotlin mobile apps, and AI tools.`;
    let canonicalPath = routePath;
    let ogType = "website";
    let isNotFound = false;
    let routeMatched = false;

    if (routePath.startsWith("/journey/")) {
      const slug = routePath.replace("/journey/", "").split("/")[0];
      const card = journeyItems.find((j) => j.slug === slug);
      if (card) {
        pageTitle = `${card.title} — ${personName}`;
        pageDesc = card.intro || card.summary || pageDesc;
        ogType = "article";
        routeMatched = true;
      } else {
        pageTitle = `Journey Not Found — ${personName}`;
        pageDesc = `The journey page you requested does not exist. Explore ${personName}'s journey, projects, and achievements instead.`;
        isNotFound = true;
      }
    } else if (routePath === "/dailylog") {
      pageTitle = `Daily Logs & Calendar — ${personName}`;
      pageDesc = `Daily development logs, achievements, media, and In-Net Calendar schedule for ${personName}.`;
      routeMatched = true;
    } else if (routePath === "/privacy") {
      pageTitle = `Privacy Policy — ${personName}`;
      pageDesc = `Privacy policy for ${personName}'s portfolio website, telemetry, contact messages, and daily logs.`;
      routeMatched = true;
    } else if (routePath === "/terms") {
      pageTitle = `Terms of Use — ${personName}`;
      pageDesc = `Terms of use for ${personName}'s portfolio website, including acceptable use, intellectual property, and contact information.`;
      routeMatched = true;
    } else if (routePath === "/certificates") {
      pageTitle = `Verified Certificates & Credentials — ${personName}`;
      pageDesc = `Browse verified academic, technical, hackathon, AI, and leadership certificates earned by ${personName}.`;
      routeMatched = true;
    } else if (isPersonalRoute) {
      pageTitle = `Personal Vault — ${personName}`;
      pageDesc = "Authorized owner access only.";
      routeMatched = true;
    } else if (isAdminRoute) {
      pageTitle = `Admin Sign In · ${personName}`;
      routeMatched = true;
    } else if (routePath === "/") {
      routeMatched = true;
    }

    if (!routeMatched && !isNotFound && !isPrivate) {
      pageTitle = `Page Not Found — ${personName}`;
      pageDesc = `The page you requested could not be found. Visit ${personName}'s portfolio home instead.`;
      canonicalPath = "/";
      isNotFound = true;
    }

    const defaultLogoUrl = "https://lh3.googleusercontent.com/d/1fWnkP6jD9UjDpT_j31OX-mVbpHrYFBn2";
    const resolvedIconUrl = toImageUrl(site.logo) || defaultLogoUrl;
    upsertLink("icon", resolvedIconUrl);
    upsertLink("apple-touch-icon", resolvedIconUrl);

    const canonicalUrl = `${baseUrl}${canonicalPath === "/" ? "/" : canonicalPath}`;
    const ogImg = `${baseUrl}/og-image.png`;

    if (!isAdminRoute) {
      document.title = pageTitle;
    }

    // Search engine indexing policy
    upsertMeta(
      "name",
      "robots",
      isPrivate
        ? "noindex, nofollow, noarchive"
        : isNotFound
          ? "noindex, follow"
          : "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1"
    );

    if (!isPrivate) {
      upsertMeta("name", "description", pageDesc);
      upsertMeta("name", "author", personName);

      // Build dynamic keywords from skills + site metadata
      const allSkills = skillGroups.flatMap((g) => g.items || []).slice(0, 18);
      const keywords = [
        personName,
        site.shortName,
        site.role,
        "Portfolio",
        "IN NET CREATIONS",
        ...allSkills,
      ]
        .filter(Boolean)
        .join(", ");
      upsertMeta("name", "keywords", keywords);

      upsertLink("canonical", canonicalUrl);

      // Open Graph
      upsertMeta("property", "og:type", ogType);
      upsertMeta("property", "og:site_name", `${personName} Portfolio`);
      upsertMeta("property", "og:title", pageTitle);
      upsertMeta("property", "og:description", pageDesc);
      upsertMeta("property", "og:url", canonicalUrl);
      upsertMeta("property", "og:image", ogImg);
      upsertMeta("property", "og:image:type", "image/png");
      upsertMeta("property", "og:image:width", "1200");
      upsertMeta("property", "og:image:height", "630");
      upsertMeta("property", "og:image:alt", `${personName} — ${site.role || "Full-Stack & Mobile Developer"}`);

      // Twitter / X
      upsertMeta("name", "twitter:card", "summary_large_image");
      upsertMeta("name", "twitter:title", pageTitle);
      upsertMeta("name", "twitter:description", pageDesc);
      upsertMeta("name", "twitter:image", ogImg);
      upsertMeta("name", "twitter:image:alt", `${personName} Developer Portfolio`);

      // Build live Schema.org JSON-LD graph (skip for soft-404 pages)
      if (isNotFound) {
        document.getElementById("seo-live-schema")?.remove();
      } else {
        const sameAs = [socials.github, socials.linkedin, socials.instagram, socials.youtube]
          .map((u) => cleanLink(u))
          .filter(Boolean);

        const startupCard = journeyItems.find((j) => j.slug === "startup");
        const startupOrgs = (startupCard?.businesses || [])
          .filter((b) => b && b.name)
          .map((b) => ({
            "@type": "Organization",
            name: b.name,
            description: b.details || b.subName || "",
            ...(cleanLink(b.website) ? { url: cleanLink(b.website) } : {}),
            founder: { "@id": `${baseUrl}/#person` },
          }));

        const projectList = projects
          .filter((p) => p && p.title && !p.title.startsWith("["))
          .slice(0, 12)
          .map((p, idx) => ({
            "@type": "ListItem",
            position: idx + 1,
            item: {
              "@type": "SoftwareApplication",
              name: p.title,
              description: p.description || "",
              applicationCategory: p.category || "DeveloperApplication",
              ...(cleanLink(p.links?.live) || cleanLink(p.links?.github)
                ? { url: cleanLink(p.links?.live) || cleanLink(p.links?.github) }
                : {}),
            },
          }));

        const jsonLd = {
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "Person",
              "@id": `${baseUrl}/#person`,
              name: personName,
              url: `${baseUrl}/`,
              jobTitle: site.role || "Full-Stack & Mobile Developer",
              description: pageDesc,
              image: ogImg,
              sameAs,
              knowsAbout: allSkills,
            },
            {
              "@type": "WebSite",
              "@id": `${baseUrl}/#website`,
              name: `${personName} Portfolio`,
              url: `${baseUrl}/`,
              publisher: { "@id": `${baseUrl}/#person` },
            },
            {
              "@type": "WebPage",
              "@id": `${canonicalUrl}#webpage`,
              url: canonicalUrl,
              name: pageTitle,
              description: pageDesc,
              isPartOf: { "@id": `${baseUrl}/#website` },
              about: { "@id": `${baseUrl}/#person` },
            },
            ...(projectList.length > 0
              ? [
                  {
                    "@type": "ItemList",
                    name: `${personName} Featured Projects`,
                    itemListElement: projectList,
                  },
                ]
              : []),
            ...startupOrgs,
          ],
        };

        let scriptEl = document.getElementById("seo-live-schema");
        if (!scriptEl) {
          scriptEl = document.createElement("script");
          scriptEl.type = "application/ld+json";
          scriptEl.id = "seo-live-schema";
          document.head.appendChild(scriptEl);
        }
        scriptEl.textContent = JSON.stringify(jsonLd);
      }
    } else {
      document.getElementById("seo-live-schema")?.remove();
    }
  }, [pathname, content]);

  return null;
}
