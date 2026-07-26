// Runtime half of the SEO system (build-time half: scripts/prerender.mjs).
//
// Every route is prerendered to a real HTML file with a complete <head>, so the
// FIRST paint of any URL already has the correct title, description, canonical,
// OG tags and JSON-LD before a single line of JavaScript runs. This hook exists
// for what happens AFTER that: client-side navigation inside the SPA, where the
// document is never reloaded and the head would otherwise stay frozen on
// whichever page the visitor happened to land on.
//
// Both halves read the same table (lib/seo.ts), so a client-side route change
// produces a head identical to that route's prerendered head.
//
// Ordering note: <SeoManager /> is mounted BEFORE <Routes /> in App.tsx, so its
// effect flushes before the active page's effects and before
// <RouteChangeTracker />. That keeps GA4's page_title (which reads
// document.title) accurate — the title is already updated when it fires.

import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { getPageSeo, jsonLdDocument, resolveSeo } from "./seo";

const JSON_LD_ID = "gp-jsonld";

/** Create-or-update a <meta> tag, keyed on `name` or `property`. */
function setMeta(attr: "name" | "property", key: string, content: string): void {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

/** Create-or-update <link rel="canonical">. */
function setCanonical(href: string): void {
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!el) {
    el = document.createElement("link");
    el.setAttribute("rel", "canonical");
    document.head.appendChild(el);
  }
  el.setAttribute("href", href);
}

/** Swap the single sitewide+page JSON-LD <script> so schema never goes stale. */
function setJsonLd(json: string): void {
  let el = document.getElementById(JSON_LD_ID) as HTMLScriptElement | null;
  if (!el) {
    el = document.createElement("script");
    el.type = "application/ld+json";
    el.id = JSON_LD_ID;
    document.head.appendChild(el);
  }
  el.textContent = json;
}

/**
 * Apply the SEO head for the current route. Mounted once, inside the router.
 * Safe during server rendering: everything happens in an effect, which never
 * runs under renderToString().
 */
export function useSeo(): void {
  const { pathname } = useLocation();

  useEffect(() => {
    const page = getPageSeo(pathname);
    const seo = resolveSeo(page);

    document.title = seo.title;
    setMeta("name", "description", seo.description);
    setMeta("name", "robots", seo.robots);
    setCanonical(seo.canonical);

    setMeta("property", "og:type", seo.ogType);
    setMeta("property", "og:site_name", "Glenn's Plumbing");
    setMeta("property", "og:title", seo.ogTitle);
    setMeta("property", "og:description", seo.ogDescription);
    setMeta("property", "og:url", seo.canonical);
    setMeta("property", "og:image", seo.ogImage);
    setMeta("property", "og:locale", "en_US");

    setMeta("name", "twitter:card", "summary_large_image");
    setMeta("name", "twitter:title", seo.ogTitle);
    setMeta("name", "twitter:description", seo.ogDescription);
    setMeta("name", "twitter:image", seo.ogImage);

    setJsonLd(jsonLdDocument(page));
  }, [pathname]);
}
