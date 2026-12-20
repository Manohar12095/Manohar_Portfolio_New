import { Suspense, lazy, useEffect, useState } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import Nav from "./components/Nav";
import Footer from "./components/Footer";
import AdminBar from "./components/AdminBar";
import WelcomeGate from "./components/WelcomeGate";
import SiteClosedScreen from "./components/SiteClosedScreen";
import EditPortfolioTrigger from "./components/EditPortfolioTrigger";
import ErrorBoundary from "./components/ErrorBoundary";
import SEOHead from "./components/SEOHead";
import Home from "./pages/Home";
import { prefersReducedMotion } from "./hooks/useMotion";
import { useContent } from "./context/ContentContext";
import { getStoredVisitorName, initTelemetryTracking, trackPageVisit } from "./lib/telemetry";
import { checkVisitorBlockStatus } from "./lib/blocking";
import BlockedScreen from "./components/BlockedScreen";

// Route & 3D WebGL code splitting so initial mobile/laptop load stays fast and responsive.
const SceneBackground = lazy(() => import("./components/SceneBackground"));
const JourneyDetail = lazy(() => import("./pages/JourneyDetail"));
const Certificates = lazy(() => import("./pages/Certificates"));
const PersonalSpace = lazy(() => import("./pages/PersonalSpace"));
const DailyLog = lazy(() => import("./pages/DailyLog"));
const PrivacyPolicy = lazy(() => import("./pages/PrivacyPolicy"));
const Terms = lazy(() => import("./pages/Terms"));
const AdminApp = lazy(() => import("./admin/AdminApp"));

/** Scrolls to the #section in the URL, or to the top on a new page, and logs SPA route visits. */
function ScrollManager() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    trackPageVisit(`${pathname}${hash || ""}`);
  }, [pathname, hash]);

  useEffect(() => {
    if (hash) {
      const id = hash.slice(1);
      // wait a tick so the page has rendered
      const t = setTimeout(() => {
        document.getElementById(id)?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth" });
      }, 60);
      return () => clearTimeout(t);
    }
    window.scrollTo(0, 0);
  }, [pathname, hash]);
  return null;
}

export default function App() {
  const { pathname } = useLocation();
  const { ready, content } = useContent();
  const [visitorName, setVisitorName] = useState(() => getStoredVisitorName());
  const [blockStatus, setBlockStatus] = useState({ isBlocked: false, blockData: null });

  const recheckBlock = async () => {
    try {
      const res = await checkVisitorBlockStatus();
      setBlockStatus(res);
      return res;
    } catch {
      return { isBlocked: false, blockData: null };
    }
  };

  useEffect(() => {
    const cleanup = initTelemetryTracking();
    recheckBlock();
    // Fast periodic polling to catch newly enforced blocks or releases
    const timer = setInterval(recheckBlock, 6000);
    return () => {
      cleanup?.();
      clearInterval(timer);
    };
  }, []);

  // Step 1: Wait for content store initialization
  if (!ready) return <div className="boot" aria-busy="true" aria-label="Loading" />;

  // Step 2: Enforce access block globally across entire website if active
  if (blockStatus.isBlocked) {
    return (
      <BlockedScreen
        blockData={blockStatus.blockData}
        onRecheck={recheckBlock}
      />
    );
  }

  // Step 3: Admin routes are always accessible even when siteClosed is true
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    return (
      <>
        <SEOHead />
        <ErrorBoundary title="Admin Panel encountered an error">
          <Suspense fallback={<div className="adm-loading">Loading admin…</div>}>
            <AdminApp />
          </Suspense>
        </ErrorBoundary>
      </>
    );
  }

  // Step 4: Temporary close mode replaces WelcomeGate, /privacy, and all public routes
  if (content?.settings?.siteClosed === true) {
    return (
      <>
        <SEOHead />
        <Suspense fallback={null}>
          <SceneBackground paused={false} />
        </Suspense>
        <SiteClosedScreen />
      </>
    );
  }

  // Step 5: Public legal pages are reachable even before visitorName is entered
  if (pathname === "/privacy" || pathname === "/terms") {
    const isTerms = pathname === "/terms";
    return (
      <>
        <SEOHead />
        <Suspense fallback={null}>
          <SceneBackground paused={false} />
        </Suspense>
        <ErrorBoundary title={isTerms ? "Could not display Terms of Use" : "Could not display Privacy Policy"}>
          <Suspense fallback={<div className="boot" aria-busy="true" aria-label="Loading page" />}>
            {isTerms ? <Terms /> : <PrivacyPolicy />}
          </Suspense>
        </ErrorBoundary>
      </>
    );
  }

  // Step 6: Visitor name collection entry screen (3D scene paused behind solid overlay)
  if (!visitorName) {
    return (
      <>
        <SEOHead />
        <Suspense fallback={null}>
          <SceneBackground paused={true} />
        </Suspense>
        <WelcomeGate onEnter={(name) => setVisitorName(name)} />
      </>
    );
  }

  // Step 7: Authenticated visitor public portfolio
  return (
    <>
      <SEOHead />
      <Suspense fallback={null}>
        <SceneBackground paused={false} />
      </Suspense>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <Nav />
      <ScrollManager />
      <div id="main" className="page">
        <ErrorBoundary title="Could not display this page">
          <Suspense fallback={<div className="boot" aria-busy="true" aria-label="Loading page" />}>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/dailylog" element={<DailyLog />} />
              <Route path="/journey/:slug" element={<JourneyDetail />} />
              <Route path="/certificates" element={<Certificates />} />
              <Route path="/personal" element={<PersonalSpace />} />
              <Route path="/privacy" element={<PrivacyPolicy />} />
              <Route path="/terms" element={<Terms />} />
              <Route path="*" element={<Home />} />
            </Routes>
          </Suspense>
        </ErrorBoundary>
      </div>
      <Footer />
      <AdminBar />
      <EditPortfolioTrigger />
    </>
  );
}
