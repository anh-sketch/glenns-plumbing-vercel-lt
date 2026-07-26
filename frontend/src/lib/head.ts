/* ============================================================================
 * <head> RENDERER — the one function that turns a route's SEO config into HTML.
 * ----------------------------------------------------------------------------
 * Deliberately free of React, JSX and the DOM so it can run in all THREE
 * places that need a <head>, without any of them reimplementing it:
 *
 *   1. scripts/prerender.mjs (build) — via src/entry-server.tsx, which
 *      re-exports renderHead so the prerenderer only imports one module.
 *   2. vite.config.ts (dev server) — injects the same head into the served
 *      index.html per route. `vite dev` does not run the prerenderer, so
 *      without this every dev URL would serve the template's fallback title
 *      and `curl localhost` would report the homepage title on every page.
 *   3. Indirectly at runtime: src/lib/useSeo.ts writes the same values into
 *      the live document on SPA navigation.
 *
 * Keeping this React-free is load-bearing for (2): vite.config.ts is bundled
 * by esbuild before the React plugin exists, so it cannot import a .tsx module.
 * ========================================================================== */

import { jsonLdDocument, resolveSeo, type PageSeo } from "./seo";

/** Escape text destined for an HTML text node. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Escape a value destined for a double-quoted HTML attribute. */
export function escapeAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export interface RenderHeadOptions {
  /**
   * Google Search Console token. Injected into EVERY prerendered document so
   * verification works no matter which URL Google fetches. Read from the
   * VITE_GSC_VERIFICATION environment variable by scripts/prerender.mjs.
   */
  gscVerification?: string;
}

/**
 * Build the complete <head> block for a route: title, description, robots,
 * canonical, Open Graph, Twitter and one JSON-LD @graph containing the
 * sitewide business entity plus this page's nodes.
 *
 * The <title> comes from resolveSeo(), which applies TITLE_TEMPLATE /
 * TITLE_DEFAULT — so a page can never accidentally inherit another page's
 * title, and the brand suffix lives in exactly one place.
 */
export function renderHead(seo: PageSeo, options: RenderHeadOptions = {}): string {
  const r = resolveSeo(seo);
  const tags: string[] = [];

  tags.push(`<title>${escapeHtml(r.title)}</title>`);
  tags.push(`<meta name="description" content="${escapeAttr(r.description)}" />`);
  tags.push(`<meta name="robots" content="${escapeAttr(r.robots)}" />`);
  tags.push(`<link rel="canonical" href="${escapeAttr(r.canonical)}" />`);

  if (options.gscVerification) {
    tags.push(
      `<meta name="google-site-verification" content="${escapeAttr(options.gscVerification)}" />`,
    );
  }

  tags.push(`<meta property="og:type" content="${escapeAttr(r.ogType)}" />`);
  tags.push(`<meta property="og:site_name" content="Glenn's Plumbing" />`);
  tags.push(`<meta property="og:locale" content="en_US" />`);
  tags.push(`<meta property="og:title" content="${escapeAttr(r.ogTitle)}" />`);
  tags.push(`<meta property="og:description" content="${escapeAttr(r.ogDescription)}" />`);
  tags.push(`<meta property="og:url" content="${escapeAttr(r.canonical)}" />`);
  tags.push(`<meta property="og:image" content="${escapeAttr(r.ogImage)}" />`);

  tags.push(`<meta name="twitter:card" content="summary_large_image" />`);
  tags.push(`<meta name="twitter:title" content="${escapeAttr(r.ogTitle)}" />`);
  tags.push(`<meta name="twitter:description" content="${escapeAttr(r.ogDescription)}" />`);
  tags.push(`<meta name="twitter:image" content="${escapeAttr(r.ogImage)}" />`);

  // `<` is escaped so a string inside the JSON can never close the script tag.
  const jsonLd = jsonLdDocument(seo).replace(/</g, "\\u003c");
  tags.push(
    `<script type="application/ld+json" id="gp-jsonld">${jsonLd}</script>`,
  );

  return tags.map((tag) => `    ${tag}`).join("\n");
}
