/* ============================================================================
 * SSR / prerender entry point.
 * ----------------------------------------------------------------------------
 * Built by `vite build --ssr` into .ssr-build/entry-server.js and driven by
 * scripts/prerender.mjs at the end of every build. NEVER shipped to the
 * browser — the client bundle still enters through src/main.tsx.
 *
 * This module is the single entry point the prerender script imports: it turns
 * a route into <body> HTML (render) and re-exports the route table plus the
 * <head> renderer, so the script stays a thin file-writing driver and
 * everything that needs type checking is checked by `tsc --noEmit`.
 * ========================================================================== */

import { StrictMode } from "react";
import { renderToString } from "react-dom/server";
import { StaticRouter } from "react-router-dom/server";
import { AppRoutes } from "./App";

// Re-exported so scripts/prerender.mjs only has to import this one module.
export {
  NOT_FOUND_SEO,
  PAGES,
  PRERENDER_PAGES,
  SITEMAP_PAGES,
  SITE_URL,
  absoluteUrl,
} from "./lib/seo";
export type { PageSeo } from "./lib/seo";

// renderHead lives in lib/head.ts (React-free) so vite.config.ts can import it
// for the dev server too. Re-exported here because prerender.mjs destructures
// it off this bundle.
export { renderHead } from "./lib/head";
export type { RenderHeadOptions } from "./lib/head";

/**
 * Server-render a route to HTML. Uses StaticRouter (not BrowserRouter) so
 * there is no history/DOM dependency; the client re-enters through
 * BrowserRouter in main.tsx and hydrates this markup.
 */
export function render(url: string): string {
  return renderToString(
    <StrictMode>
      <StaticRouter location={url}>
        <AppRoutes />
      </StaticRouter>
    </StrictMode>,
  );
}
