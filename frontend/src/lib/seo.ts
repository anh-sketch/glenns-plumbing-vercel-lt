/* ============================================================================
 * Glenn's Plumbing — SEO SINGLE SOURCE OF TRUTH
 * ----------------------------------------------------------------------------
 * Consumed by THREE places, which is the whole point of this file:
 *
 *   1. scripts/prerender.mjs (build time, Node) — via src/entry-server.tsx.
 *      Writes the real <head> into every prerendered dist/<route>/index.html.
 *   2. src/lib/useSeo.ts (runtime, browser) — keeps <title>, description,
 *      canonical, OG/Twitter and JSON-LD correct across SPA navigations, so a
 *      client-side route change ends up byte-identical to the prerendered head.
 *   3. scripts/prerender.mjs again — generates dist/sitemap.xml from PAGES, so
 *      the sitemap can never drift from the routes that actually exist.
 *
 * This module is intentionally PURE DATA + PURE FUNCTIONS:
 *   - no React, no DOM, no import.meta.env
 * so it can be imported by a plain Node script and by the browser bundle alike.
 *
 * ⚠️  NEVER add `aggregateRating`, `review`, or `ratingValue` to any schema
 *     here. The business has no verified review source; fabricated review
 *     markup is a Google manual-action risk. BIZ.rating exists in data.ts for
 *     on-page marketing copy only — it must not become structured data.
 * ========================================================================== */

import { BIZ } from "./biz";
import { faqFor, SERVICE_DETAILS } from "./data";

/** Canonical origin. No trailing slash. */
export const SITE_URL = "https://glennph.com";

/** Default social share image (must be an absolute URL for OG/Twitter). */
export const DEFAULT_OG_IMAGE = `${SITE_URL}/images/hero-pipe-leak-repair.jpg`;

/** E.164 phone, used by structured data (BIZ.phone is the human-readable form). */
export const PHONE_E164 = "+16469632616";

/** Stable @id anchors so every page references the SAME business entity. */
export const BUSINESS_ID = `${SITE_URL}/#business`;
export const WEBSITE_ID = `${SITE_URL}/#website`;

export type JsonLdNode = Record<string, unknown>;

/* ----------------------------------------------------------------------------
 * TITLE TEMPLATE
 * ----------------------------------------------------------------------------
 * Every page title used to repeat the brand by hand, which is how a page ends
 * up shipping the wrong <title>: the brand suffix is easy to forget, easy to
 * mistype, and impossible to change in one place.
 *
 * Instead a page declares only its own SEGMENT (`title`) and the brand suffix
 * is applied here, once. A page that needs full control of the whole string
 * declares `titleAbsolute` instead and the template is skipped. A page that
 * declares neither falls back to TITLE_DEFAULT.
 *
 * Derived from BIZ.name rather than hardcoded so the brand exists in exactly
 * one place sitewide (lib/data.ts).
 * -------------------------------------------------------------------------- */

/** Applied to a page's `title` segment. `%s` is the segment. */
export const TITLE_TEMPLATE = `%s | ${BIZ.name}`;

/** Used when a page declares neither `title` nor `titleAbsolute`. */
export const TITLE_DEFAULT = `${BIZ.name} | Licensed 24/7 Master Plumber in NYC`;

/** Apply TITLE_TEMPLATE / TITLE_DEFAULT to a page's declared title fields. */
export function resolveTitle(seo: Pick<PageSeo, "title" | "titleAbsolute">): string {
  if (seo.titleAbsolute) return seo.titleAbsolute;
  if (seo.title) return TITLE_TEMPLATE.replace("%s", seo.title);
  return TITLE_DEFAULT;
}

export interface PageSeo {
  /** Route path exactly as declared in App.tsx. "/" for the homepage. */
  path: string;
  /**
   * This page's own title SEGMENT, without the brand — the brand suffix comes
   * from TITLE_TEMPLATE. Ignored when `titleAbsolute` is set.
   */
  title?: string;
  /** The complete <title>, used verbatim. Overrides `title`. */
  titleAbsolute?: string;
  description: string;
  /** Falls back to the RESOLVED title when omitted. */
  ogTitle?: string;
  /** Falls back to `description` when omitted. */
  ogDescription?: string;
  /** Absolute URL. Falls back to DEFAULT_OG_IMAGE. */
  ogImage?: string;
  /** Defaults to "website". */
  ogType?: string;
  /** Defaults to "index, follow, max-image-preview:large". */
  robots?: string;
  /** Page-level schema nodes, merged into the sitewide @graph. */
  jsonLd?: JsonLdNode[];
  /** false = render an empty SPA shell instead of server-rendering the route. */
  prerender?: boolean;
  /** false = keep out of sitemap.xml. */
  inSitemap?: boolean;
  /** ISO date of the last meaningful CONTENT change (not the last build). */
  lastmod?: string;
  changefreq?: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  priority?: string;
}

const DEFAULT_ROBOTS = "index, follow, max-image-preview:large";
const NOINDEX = "noindex, nofollow";

/** Date the current copy/meta was last revised. Bump per page when it changes. */
const LASTMOD = "2026-07-24";

/** Absolute URL for a route path. "/" -> https://glennph.com/ */
export function absoluteUrl(path: string): string {
  if (path === "/") return `${SITE_URL}/`;
  return `${SITE_URL}${path}`;
}

/* ----------------------------------------------------------------------------
 * SITEWIDE SCHEMA — emitted in the <head> of every prerendered page.
 * -------------------------------------------------------------------------- */

/**
 * The business entity. Every other node on the site points at BUSINESS_ID
 * instead of redefining the company, which is what lets Google consolidate
 * the whole site into one local entity.
 *
 * NAP is taken verbatim from lib/data.ts (BIZ) — the same strings shown in the
 * footer — because Name/Address/Phone consistency between the page, the schema
 * and the Google Business Profile is the single biggest local-SEO lever.
 */
export function businessNode(): JsonLdNode {
  return {
    "@type": ["Plumber", "LocalBusiness"],
    "@id": BUSINESS_ID,
    name: BIZ.name,
    legalName: BIZ.legalName,
    url: `${SITE_URL}/`,
    telephone: PHONE_E164,
    email: BIZ.email,
    image: `${SITE_URL}/images/glenns-logo.png`,
    logo: `${SITE_URL}/icon-512.png`,
    priceRange: "$$",
    currenciesAccepted: "USD",
    slogan: "Upfront flat-rate plumbing, 24/7 across NYC.",
    description:
      `${BIZ.name} is a licensed NYC Master Plumber (Lic# ${BIZ.licenseNo}) providing 24/7 ` +
      `emergency plumbing, drain cleaning, water heater installation, heating and boiler ` +
      `service across Manhattan, Brooklyn, Queens and the Bronx, with upfront flat-rate ` +
      `pricing and a 12-month workmanship guarantee.`,
    address: {
      "@type": "PostalAddress",
      streetAddress: "342 W 71st St",
      addressLocality: "New York",
      addressRegion: "NY",
      postalCode: "10023",
      addressCountry: "US",
    },
    geo: {
      "@type": "GeoCoordinates",
      latitude: "40.7795587",
      longitude: "-73.986632",
    },
    areaServed: BIZ.areas.map((name) => ({ "@type": "City", name })),
    openingHoursSpecification: [
      {
        "@type": "OpeningHoursSpecification",
        dayOfWeek: [
          "Monday",
          "Tuesday",
          "Wednesday",
          "Thursday",
          "Friday",
          "Saturday",
          "Sunday",
        ],
        opens: "00:00",
        closes: "23:59",
      },
    ],
    // The license, expressed three ways so every consumer can read it:
    // a machine-readable identifier, a credential object, and the founder.
    identifier: {
      "@type": "PropertyValue",
      name: "NYC Master Plumber License",
      value: BIZ.licenseNo,
    },
    hasCredential: {
      "@type": "EducationalOccupationalCredential",
      credentialCategory: "license",
      name: `NYC Master Plumber License #${BIZ.licenseNo}`,
      identifier: BIZ.licenseNo,
      recognizedBy: {
        "@type": "GovernmentOrganization",
        name: "New York City Department of Buildings",
        url: "https://www.nyc.gov/site/buildings/index.page",
      },
    },
    founder: {
      "@type": "Person",
      name: BIZ.owner,
      jobTitle: BIZ.ownerTitle,
      hasCredential: {
        "@type": "EducationalOccupationalCredential",
        credentialCategory: "license",
        name: `NYC Master Plumber License #${BIZ.licenseNo}`,
      },
    },
    contactPoint: {
      "@type": "ContactPoint",
      telephone: PHONE_E164,
      contactType: "emergency",
      areaServed: BIZ.areas.map((name) => ({ "@type": "City", name })),
      availableLanguage: ["en"],
      hoursAvailable: {
        "@type": "OpeningHoursSpecification",
        dayOfWeek: [
          "Monday",
          "Tuesday",
          "Wednesday",
          "Thursday",
          "Friday",
          "Saturday",
          "Sunday",
        ],
        opens: "00:00",
        closes: "23:59",
      },
    },
    hasOfferCatalog: {
      "@type": "OfferCatalog",
      name: "Plumbing, Heating & Drain Services",
      itemListElement: SERVICE_DETAILS.map((s) => ({
        "@type": "Offer",
        itemOffered: {
          "@type": "Service",
          name: s.nav,
          url: absoluteUrl(`/services/${s.slug}`),
        },
      })),
    },
  };
}

/** The website entity — helps Google resolve the site name in results. */
export function websiteNode(): JsonLdNode {
  return {
    "@type": "WebSite",
    "@id": WEBSITE_ID,
    url: `${SITE_URL}/`,
    name: BIZ.name,
    inLanguage: "en-US",
    publisher: { "@id": BUSINESS_ID },
  };
}

/* ----------------------------------------------------------------------------
 * PER-PAGE SCHEMA HELPERS
 * -------------------------------------------------------------------------- */

/** A WebPage node bound to the sitewide business + website entities. */
export function webPageNode(path: string, name: string, description: string): JsonLdNode {
  const url = absoluteUrl(path);
  return {
    "@type": "WebPage",
    "@id": `${url}#webpage`,
    url,
    name,
    description,
    inLanguage: "en-US",
    isPartOf: { "@id": WEBSITE_ID },
    about: { "@id": BUSINESS_ID },
    primaryImageOfPage: DEFAULT_OG_IMAGE,
  };
}

/**
 * BreadcrumbList for a real hierarchy. `trail` excludes Home, which is always
 * position 1. Only emitted where a hierarchy genuinely exists — a flat page
 * with a fake breadcrumb is worse than no breadcrumb.
 */
export function breadcrumbNode(
  path: string,
  trail: { name: string; path: string }[],
): JsonLdNode {
  const items = [{ name: "Home", path: "/" }, ...trail];
  return {
    "@type": "BreadcrumbList",
    "@id": `${absoluteUrl(path)}#breadcrumb`,
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}

/**
 * FAQPage built from the SAME generator the page renders (data.ts faqFor), so
 * the markup can never claim a Q&A the visitor cannot see on the page.
 */
export function faqNode(path: string, items: { q: string; a: string }[]): JsonLdNode {
  return {
    "@type": "FAQPage",
    "@id": `${absoluteUrl(path)}#faq`,
    mainEntity: items.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };
}

/* ----------------------------------------------------------------------------
 * SERVICE DETAIL PAGES — hand-written meta (6 pages; quality beats templating)
 * -------------------------------------------------------------------------- */

interface ServiceMeta {
  title: string;
  description: string;
  serviceType: string;
}

const SERVICE_META: Record<string, ServiceMeta> = {
  "plumbing-repair": {
    title: "Plumbing Repair NYC — Same-Day Leak & Fixture Repair",
    description:
      "Same-day plumbing repair across NYC. Leaks, running toilets, weak pressure and worn fixtures fixed to last, at a flat rate from $350 that you approve before we start.",
    serviceType: "Plumbing repair",
  },
  "pipe-leak-sump-pump": {
    title: "Pipe Leak & Sump Pump Repair NYC — Stop Drips and Flooding",
    description:
      "We trace hidden pipe leaks, replace valves and supply lines, and keep NYC basements dry with sump pump service. Flat rate from $350, free sump-pump estimates.",
    serviceType: "Pipe leak repair and sump pump service",
  },
  "drain-cleaning": {
    title: "Drain Cleaning NYC — Flat-Rate Drain Clearing from $375",
    description:
      "Slow sinks, gurgling pipes or a backed-up main line? We power-snake, camera-inspect and clear NYC drains from $375 flat — priced by drain, with no hourly meter.",
    serviceType: "Drain cleaning",
  },
  "water-heater-installation": {
    title: "Water Heater Installation NYC — Same-Day Hot Water",
    description:
      "Right-sized tank water heaters installed the same day in NYC, from $3,000 with the permit included, the old unit hauled away and a 1-year labor warranty. Financing available.",
    serviceType: "Water heater installation",
  },
  "heating-hvac": {
    title: "Heating & HVAC Repair NYC — Cold Rooms and Gas Safety",
    description:
      "Cold radiators, a failing circulator pump or a DOB gas inspection deadline? A licensed Master Plumber handles NYC-code heating and gas work from $350, compliance report included.",
    serviceType: "Heating and gas appliance service",
  },
  "boiler-maintenance": {
    title: "Boiler Maintenance NYC — Prevent Winter Breakdowns",
    description:
      "Annual boiler inspection and diagnostics for NYC buildings from $350. We catch pilot faults, lockouts and pressure loss before they become a freezing-night emergency.",
    serviceType: "Boiler maintenance and inspection",
  },
};

/** Service pages: WebPage + Service + BreadcrumbList + FAQPage. */
function serviceJsonLd(slug: string): JsonLdNode[] {
  const svc = SERVICE_DETAILS.find((s) => s.slug === slug);
  const meta = SERVICE_META[slug];
  if (!svc || !meta) return [];

  const path = `/services/${slug}`;
  const url = absoluteUrl(path);

  return [
    webPageNode(path, meta.title, meta.description),
    {
      "@type": "Service",
      "@id": `${url}#service`,
      name: svc.nav,
      serviceType: meta.serviceType,
      description: svc.lead,
      url,
      provider: { "@id": BUSINESS_ID },
      areaServed: BIZ.areas.map((name) => ({ "@type": "City", name })),
      availableChannel: {
        "@type": "ServiceChannel",
        serviceUrl: url,
        servicePhone: {
          "@type": "ContactPoint",
          telephone: PHONE_E164,
          contactType: "reservations",
        },
      },
      offers: svc.tiers
        .filter((t) => /^\$[\d,]+$/.test(t.price) || /^From \$[\d,]+$/.test(t.price))
        .map((t) => ({
          "@type": "Offer",
          name: t.name,
          price: t.price.replace(/^From /, "").replace(/[$,]/g, ""),
          priceCurrency: "USD",
          availability: "https://schema.org/InStock",
          url,
        })),
    },
    breadcrumbNode(path, [{ name: svc.nav, path }]),
    faqNode(path, faqFor(svc)),
  ];
}

/* ----------------------------------------------------------------------------
 * THE ROUTE TABLE — everything downstream is generated from this.
 * Adding a public route? Add it HERE, then add a rewrite line in vercel.json.
 * -------------------------------------------------------------------------- */

export const PAGES: PageSeo[] = [
  {
    path: "/",
    // Absolute: the homepage leads with the primary keyword rather than the
    // brand, so it does not use the "%s | Brand" template.
    titleAbsolute: "Licensed NYC Master Plumber | 24/7 Service | Glenn's Plumbing",
    description:
      `Licensed NYC Master Plumber (Lic# ${BIZ.licenseNo}), on call 24/7 for leaks, drains, water ` +
      `heaters and boilers across all four boroughs. Call ${BIZ.phone}.`,
    ogTitle: "Glenn's Plumbing | Licensed Master Plumber in NYC",
    ogDescription:
      "24/7 licensed NYC Master Plumber. Drain cleaning, water heaters, boilers and repairs with upfront flat-rate pricing. Serving Manhattan, Brooklyn, Queens and the Bronx.",
    lastmod: LASTMOD,
    changefreq: "weekly",
    priority: "1.0",
    jsonLd: [
      webPageNode(
        "/",
        "Glenn's Plumbing — Licensed Master Plumber in NYC",
        "Licensed NYC Master Plumber on call 24/7 for emergency plumbing, drain cleaning, water heater and boiler service across Manhattan, Brooklyn, Queens and the Bronx.",
      ),
    ],
  },
  {
    path: "/pricing",
    title: "Plumber Prices NYC — Upfront Flat-Rate Pricing",
    description:
      "See what NYC plumbing actually costs. Flat-rate prices for drain cleaning, water heaters, boilers and repairs — approved before we start, with no hourly meter.",
    lastmod: LASTMOD,
    changefreq: "monthly",
    priority: "0.9",
    jsonLd: [
      webPageNode(
        "/pricing",
        "Plumber Prices NYC — Upfront Flat-Rate Pricing",
        "Flat-rate NYC plumbing prices for drain cleaning, water heaters, boilers and repairs, approved before any work begins.",
      ),
      breadcrumbNode("/pricing", [{ name: "Pricing", path: "/pricing" }]),
    ],
  },

  // ---- Service detail pages (dynamic /services/:slug, statically enumerated) --
  ...SERVICE_DETAILS.map<PageSeo>((svc) => {
    const meta = SERVICE_META[svc.slug];
    return {
      path: `/services/${svc.slug}`,
      title: meta.title,
      description: meta.description,
      ogTitle: meta.title,
      ogImage: svc.image ? `${SITE_URL}/${svc.image.replace(/^\//, "")}` : DEFAULT_OG_IMAGE,
      lastmod: LASTMOD,
      changefreq: "monthly",
      priority: "0.8",
      jsonLd: serviceJsonLd(svc.slug),
    };
  }),

  // ---- Emergency hub (primary keyword target: "24 hour plumber nyc") --------
  {
    path: "/24-hour-plumber-nyc",
    // Absolute: this title carries its own coverage qualifier before the brand,
    // so the "%s | Brand" template would produce the brand twice.
    titleAbsolute: "24 Hour Plumber NYC | Emergency Plumbing, All 4 Boroughs | Glenn's Plumbing",
    description:
      `Need a 24 hour plumber in NYC? A licensed Master Plumber is on call right now for burst ` +
      `pipes, sewer backups and no-heat nights. Flat-rate pricing. Call ${BIZ.phone}.`,
    // Shorter than the <title> on purpose: social cards truncate hard.
    ogTitle: "24 Hour Plumber NYC | Emergency Plumber On Call Now",
    lastmod: LASTMOD,
    changefreq: "monthly",
    priority: "0.9",
    // WebPage / Service / FAQPage for this route are rendered inside the page
    // component itself (EmergencyPlumberNyc.tsx) and land in the prerendered
    // <body>. Only the breadcrumb is added here — no duplicate @id nodes.
    jsonLd: [
      breadcrumbNode("/24-hour-plumber-nyc", [
        { name: "24 Hour Plumber NYC", path: "/24-hour-plumber-nyc" },
      ]),
    ],
  },

  // ---- Brooklyn spoke off the emergency hub --------------------------------
  {
    path: "/emergency-plumber-brooklyn",
    // Absolute, same reason as the hub above.
    titleAbsolute: "Emergency Plumber Brooklyn | 24/7 Licensed Plumbing | Glenn's Plumbing",
    description:
      `Emergency plumber in Brooklyn, 24/7. Burst pipes, sewer backups, no hot water and basement ` +
      `flooding handled tonight by a licensed Master Plumber. Call ${BIZ.phone}.`,
    // Shorter than the <title> on purpose: social cards truncate hard.
    ogTitle: "Emergency Plumber Brooklyn | 24/7 Same-Day Service",
    lastmod: LASTMOD,
    changefreq: "monthly",
    priority: "0.8",
    // Same as the hub: page-level schema ships in the component's body output.
    // The breadcrumb encodes the real hub -> spoke hierarchy.
    jsonLd: [
      breadcrumbNode("/emergency-plumber-brooklyn", [
        { name: "24 Hour Plumber NYC", path: "/24-hour-plumber-nyc" },
        { name: "Emergency Plumber Brooklyn", path: "/emergency-plumber-brooklyn" },
      ]),
    ],
  },

  // ---- Legal ---------------------------------------------------------------
  {
    path: "/privacy",
    title: "Privacy Policy",
    description:
      "How Glenn's Plumbing collects, uses and protects the information you share when you request a quote or call our 24/7 line.",
    lastmod: LASTMOD,
    changefreq: "yearly",
    priority: "0.3",
    jsonLd: [
      webPageNode(
        "/privacy",
        "Privacy Policy",
        "How Glenn's Plumbing collects, uses and protects your information.",
      ),
      breadcrumbNode("/privacy", [{ name: "Privacy Policy", path: "/privacy" }]),
    ],
  },
  {
    path: "/terms",
    title: "Terms of Service",
    description:
      "The terms that apply when you book plumbing work with Glenn's Plumbing, including quotes, scheduling and our 12-month workmanship guarantee.",
    lastmod: LASTMOD,
    changefreq: "yearly",
    priority: "0.3",
    jsonLd: [
      webPageNode(
        "/terms",
        "Terms of Service",
        "The terms that apply when you book plumbing work with Glenn's Plumbing.",
      ),
      breadcrumbNode("/terms", [{ name: "Terms of Service", path: "/terms" }]),
    ],
  },

  // ---- Private app shell ---------------------------------------------------
  // Prerendered as an EMPTY shell: Admin.tsx reads localStorage during render,
  // which does not exist in Node. It is noindex + robots.txt-disallowed anyway.
  {
    path: "/admin",
    title: "Admin",
    description: "Internal dashboard for Glenn's Plumbing.",
    robots: NOINDEX,
    prerender: false,
    inSitemap: false,
  },
];

/** Head config for the catch-all 404 document (dist/404.html). */
export const NOT_FOUND_SEO: PageSeo = {
  path: "/404",
  title: "Page Not Found",
  description:
    "That page doesn't exist. Head back to the homepage, or call Glenn's Plumbing 24/7 at (646) 963-2616.",
  robots: NOINDEX,
  inSitemap: false,
};

/** Routes that get a server-rendered body (everything except the admin shell). */
export const PRERENDER_PAGES: PageSeo[] = PAGES.filter((p) => p.prerender !== false);

/** Routes listed in sitemap.xml. */
export const SITEMAP_PAGES: PageSeo[] = PAGES.filter(
  (p) => p.inSitemap !== false && (p.robots ?? DEFAULT_ROBOTS) !== NOINDEX,
);

/** Look up the SEO config for a pathname. Returns NOT_FOUND_SEO for unknown routes. */
export function getPageSeo(pathname: string): PageSeo {
  // Normalize a trailing slash ("/pricing/" -> "/pricing") but keep the root.
  const path =
    pathname.length > 1 && pathname.endsWith("/") ? pathname.replace(/\/+$/, "") : pathname;
  return PAGES.find((p) => p.path === path) ?? NOT_FOUND_SEO;
}

/** Resolved head values for a page, with all defaults applied. */
export interface ResolvedSeo {
  path: string;
  title: string;
  description: string;
  canonical: string;
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  ogType: string;
  robots: string;
  jsonLd: JsonLdNode[];
}

/**
 * Apply defaults and merge the sitewide entities into the page's @graph.
 * Both the prerender script and the browser hook call this, which is what
 * guarantees the client head matches the prerendered head exactly.
 */
export function resolveSeo(seo: PageSeo): ResolvedSeo {
  const title = resolveTitle(seo);
  return {
    path: seo.path,
    title,
    description: seo.description,
    canonical: absoluteUrl(seo.path),
    ogTitle: seo.ogTitle ?? title,
    ogDescription: seo.ogDescription ?? seo.description,
    ogImage: seo.ogImage ?? DEFAULT_OG_IMAGE,
    ogType: seo.ogType ?? "website",
    robots: seo.robots ?? DEFAULT_ROBOTS,
    jsonLd: [businessNode(), websiteNode(), ...(seo.jsonLd ?? [])],
  };
}

/**
 * The full JSON-LD document for a page: one @graph containing the business,
 * the website and the page-level nodes. Serialized into a single <script>.
 */
export function jsonLdDocument(seo: PageSeo): string {
  const resolved = resolveSeo(seo);
  return JSON.stringify({
    "@context": "https://schema.org",
    "@graph": resolved.jsonLd,
  });
}
