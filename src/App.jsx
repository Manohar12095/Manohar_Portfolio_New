import { Suspense, lazy, useEffect, useState } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import Nav from "./components/Nav";
import Footer from "./components/Footer";
import AdminBar from "./components/AdminBar";
import WelcomeGate from "./components/WelcomeGate";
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

function PublicSite() {
  const [visitorName, setVisitorName] = useState(() => getStoredVisitorName());

  return (
    <>
      <Suspense fallback={null}>
        <SceneBackground />
      </Suspense>
      {!visitorName ? (
        <WelcomeGate onEnter={(name) => setVisitorName(name)} />
      ) : (
        <>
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
                  <Route path="/journey/:slug" element={<JourneyDetail />} />
                  <Route path="/certificates" element={<Certificates />} />
                  <Route path="/personal" element={<PersonalSpace />} />
                  <Route path="*" element={<Home />} />
                </Routes>
              </Suspense>
            </ErrorBoundary>
          </div>
          <Footer />
          <AdminBar />
          <EditPortfolioTrigger />
        </>
      )}
    </>
  );
}

export default function App() {
  const { pathname } = useLocation();
  const { ready } = useContent();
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

  // with a database the saved content arrives a moment after load; browser storage is ready at once
  if (!ready) return <div className="boot" aria-busy="true" aria-label="Loading" />;

  // Enforce access block globally across entire website if active
  if (blockStatus.isBlocked) {
    return (
      <BlockedScreen
        blockData={blockStatus.blockData}
        onRecheck={recheckBlock}
      />
    );
  }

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
  return (
    <>
      <SEOHead />
      <PublicSite />
    </>
  );
}
