import { useEffect } from "react";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import Home from "./pages/Home";
import Pricing from "./pages/Pricing";
import ServiceDetail from "./pages/ServiceDetail";
import EmergencyPlumberNyc from "./pages/EmergencyPlumberNyc";
import EmergencyPlumberBrooklyn from "./pages/EmergencyPlumberBrooklyn";
import Admin from "./pages/Admin";
import Privacy from "./pages/Privacy";
import Terms from "./pages/Terms";
import NotFound from "./pages/NotFound";
import { trackPageView } from "./lib/analytics";
import { initAutoClickTracking, trackRoute } from "./lib/track";
import { useSeo } from "./lib/useSeo";

/**
 * Keeps <title>, description, canonical, OG/Twitter and JSON-LD in sync on
 * client-side navigation, reading the same route table (lib/seo.ts) that
 * scripts/prerender.mjs uses to write each prerendered <head>. Pages therefore
 * no longer set document.title themselves — one source of truth, no drift.
 *
 * Mounted BEFORE <Routes /> so its effect flushes before the active page's
 * effects and before <RouteChangeTracker />, which means document.title is
 * already correct when the GA4 page_view fires.
 *
 * Renders nothing during prerendering: all of its work happens in an effect,
 * and effects never run under renderToString().
 */
function SeoManager() {
  useSeo();
  return null;
}

/**
 * Fires a GA4 page_view on the initial load and on every client-side route
 * change. Rendered AFTER <Routes /> so the active page's effects have already
 * run by the time this effect reads document.title — giving accurate
 * page_title reporting per route.
 *
 * Also feeds the first-party pipeline (lib/track.ts → /api/track → Supabase
 * analytics_events): route-level page/service views, quote-form abandon on SPA
 * navigation, and — via the one-time click listener — tel:/sms:/outbound
 * clicks. GA4 is for humans in the GA dashboard; analytics_events is what the
 * co-founder agent reads via SQL.
 */
function RouteChangeTracker() {
  const location = useLocation();

  useEffect(() => {
    initAutoClickTracking();
  }, []);

  useEffect(() => {
    trackPageView(location.pathname, location.search);
    trackRoute(location.pathname);
  }, [location.pathname, location.search]);

  return null;
}

/**
 * The routed tree WITHOUT a router around it, so the exact same subtree can be
 * mounted under BrowserRouter in the browser (App, below) and under
 * StaticRouter during prerendering (src/entry-server.tsx). Sharing one subtree
 * is what guarantees the prerendered HTML matches what the client hydrates.
 */
export function AppRoutes() {
  return (
    <>
      <SeoManager />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/pricing" element={<Pricing />} />
        <Route path="/services/:slug" element={<ServiceDetail />} />
        <Route path="/24-hour-plumber-nyc" element={<EmergencyPlumberNyc />} />
        <Route path="/emergency-plumber-brooklyn" element={<EmergencyPlumberBrooklyn />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
      <RouteChangeTracker />
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
