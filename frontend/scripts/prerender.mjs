/* ============================================================================
 * Glenn's Plumbing — post-build prerenderer
 * ----------------------------------------------------------------------------
 * WHY THIS EXISTS
 *   The site is a client-rendered Vite + React Router SPA. Before this script,
 *   every URL served the same near-empty index.html: crawlers received a <div
 *   id="root"></div> and nothing else, which is why Semrush only ever found 5
 *   pages and detected zero structured data.
 *
 * WHAT IT DOES
 *   After `vite build` (client bundle) and `vite build --ssr` (server bundle),
 *   this walks the route table in src/lib/seo.ts and, for each public route:
 *
 *     1. renders the real React tree to an HTML string (StaticRouter),
 *     2. builds that route's <head> — title, description, canonical, OG,
 *        Twitter, the GSC token and a JSON-LD @graph,
 *     3. writes dist/<route>/index.html with both injected into the template.
 *
 *   It then regenerates dist/sitemap.xml from the same table, so the sitemap
 *   can never list a route that does not exist (or miss one that does).
 *
 * HOW IT RUNS
 *   `npm run build` chains it automatically; see package.json. It needs no
 *   headless browser and no extra dependencies — react-dom/server and
 *   react-router-dom/server are already part of the app's runtime deps, which
 *   is exactly why this approach was chosen over Puppeteer-based prerenderers.
 * ========================================================================== */

import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");
const DIST = join(ROOT, "dist");
const SSR_BUILD = join(ROOT, ".ssr-build");
const SSR_ENTRY = join(SSR_BUILD, "entry-server.js");
const VITE_HTML = join(DIST, "index.html");

// Vite writes its HTML to dist/index.html — which is also where the prerendered
// HOMEPAGE has to go. Writing the homepage therefore destroys the template.
// So the pristine template is snapshotted here on the first run, letting
// `npm run prerender` be re-run any number of times without a rebuild.
const TEMPLATE_SNAPSHOT = join(SSR_BUILD, "template.html");

/** Minimum rendered body length before we call a page "real HTML". */
const MIN_BODY_BYTES = 1000;

/* ---------------------------------------------------------------------------
 * Environment
 * ------------------------------------------------------------------------- */

/**
 * Read VITE_* values the way Vite would, so a local `npm run build` behaves
 * like a Vercel build. Real environment variables always win — that is how the
 * token gets in on Vercel, where there is no .env file in the repo.
 */
function readEnvFiles() {
  const values = {};
  for (const file of [".env", ".env.production", ".env.production.local", ".env.local"]) {
    const path = join(ROOT, file);
    if (!existsSync(path)) continue;
    for (const rawLine of readFileSync(path, "utf8").split("\n")) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq === -1) continue;
      const key = line.slice(0, eq).trim();
      let value = line.slice(eq + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      values[key] = value;
    }
  }
  return values;
}

const fileEnv = readEnvFiles();

/**
 * Google Search Console verification token.
 *
 * Set it once as a Vercel Environment Variable named VITE_GSC_VERIFICATION
 * (Project → Settings → Environment Variables) and redeploy — no code change.
 * The value is the `content="..."` string from GSC's "HTML tag" method, NOT the
 * whole <meta> tag. Every prerendered document gets the tag, so verification
 * succeeds whichever URL Google fetches.
 */
const GSC_VERIFICATION = (
  process.env.VITE_GSC_VERIFICATION ??
  fileEnv.VITE_GSC_VERIFICATION ??
  ""
).trim();

/* ---------------------------------------------------------------------------
 * Load build output
 * ------------------------------------------------------------------------- */

if (!existsSync(SSR_ENTRY)) {
  console.error(
    `\n[prerender] Missing ${SSR_ENTRY}.\n` +
      `[prerender] Run \`npm run build:ssr\` first (npm run build does every step).\n`,
  );
  process.exit(1);
}

const HEAD_MARKER = /<!--app-head-->[\s\S]*?<!--\/app-head-->/;
const ROOT_DIV = '<div id="root"></div>';

/**
 * Resolve the pristine Vite-built HTML template.
 *
 * First run after `vite build`: dist/index.html still has the markers, so it IS
 * the template — snapshot it.
 * Re-run without rebuilding: dist/index.html is now the prerendered homepage,
 * so fall back to the snapshot.
 */
function loadTemplate() {
  if (existsSync(VITE_HTML)) {
    const html = readFileSync(VITE_HTML, "utf8");
    if (HEAD_MARKER.test(html) && html.includes(ROOT_DIV)) {
      mkdirSync(SSR_BUILD, { recursive: true });
      writeFileSync(TEMPLATE_SNAPSHOT, html, "utf8");
      return html;
    }
  }

  if (existsSync(TEMPLATE_SNAPSHOT)) {
    return readFileSync(TEMPLATE_SNAPSHOT, "utf8");
  }

  console.error(
    `\n[prerender] No usable HTML template found.\n` +
      `[prerender] Expected either a freshly built ${VITE_HTML} containing the\n` +
      `[prerender] <!--app-head--> ... <!--/app-head--> markers and \`${ROOT_DIV}\`,\n` +
      `[prerender] or a snapshot at ${TEMPLATE_SNAPSHOT}.\n` +
      `[prerender] Run \`npm run build\` (which runs vite build first).\n`,
  );
  process.exit(1);
}

const template = loadTemplate();

// The SSR bundle externalizes node_modules, so give it a CJS require anchored
// at the frontend root (Vite emits `require(...)` calls for those externals).
const require = createRequire(join(ROOT, "package.json"));
globalThis.require ??= require;

const server = await import(pathToFileURL(SSR_ENTRY).href);
const { render, renderHead, PAGES, PRERENDER_PAGES, SITEMAP_PAGES, NOT_FOUND_SEO, absoluteUrl } =
  server;

/* ---------------------------------------------------------------------------
 * Helpers
 * ------------------------------------------------------------------------- */

/** Route path -> file inside dist. "/" -> index.html, "/a/b" -> a/b/index.html */
function outputFileFor(routePath) {
  if (routePath === "/") return join(DIST, "index.html");
  return join(DIST, routePath.replace(/^\//, ""), "index.html");
}

/** Assemble a full document from the template + a route's head and body. */
function buildDocument(seo, bodyHtml) {
  const head = renderHead(seo, { gscVerification: GSC_VERIFICATION });
  return template
    .replace(HEAD_MARKER, head.trimStart())
    .replace(
      ROOT_DIV,
      bodyHtml
        ? `<div id="root" data-prerendered="true">${bodyHtml}</div>`
        : ROOT_DIV,
    );
}

async function writeDocument(file, contents) {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, contents, "utf8");
}

/** dist-relative path, for tidy logging. */
function rel(file) {
  return file.slice(DIST.length + 1);
}

/* ---------------------------------------------------------------------------
 * 1. Prerender every public route
 * ------------------------------------------------------------------------- */

const failures = [];
let written = 0;

for (const seo of PRERENDER_PAGES) {
  let bodyHtml = "";
  try {
    bodyHtml = render(seo.path);
  } catch (error) {
    failures.push(`${seo.path} — render threw: ${error?.stack || error}`);
    continue;
  }

  if (bodyHtml.length < MIN_BODY_BYTES) {
    failures.push(
      `${seo.path} — rendered only ${bodyHtml.length} bytes of HTML ` +
        `(expected at least ${MIN_BODY_BYTES}). The route probably did not match.`,
    );
    continue;
  }

  const file = outputFileFor(seo.path);
  await writeDocument(file, buildDocument(seo, bodyHtml));
  written += 1;
  console.log(
    `[prerender] ${seo.path.padEnd(34)} -> ${rel(file).padEnd(46)} ${bodyHtml.length} bytes`,
  );
}

/* ---------------------------------------------------------------------------
 * 2. Non-prerendered routes get an empty SPA shell with correct meta
 * ------------------------------------------------------------------------- */

for (const seo of PAGES.filter((p) => p.prerender === false)) {
  const file = outputFileFor(seo.path);
  await writeDocument(file, buildDocument(seo, ""));
  written += 1;
  console.log(`[prerender] ${seo.path.padEnd(34)} -> ${rel(file).padEnd(46)} SPA shell (noindex)`);
}

/* ---------------------------------------------------------------------------
 * 3. 404 document — the destination of the SPA catch-all rewrite.
 *    Prerendered from the real NotFound route so the markup the browser
 *    hydrates matches what the client router renders for an unknown path.
 * ------------------------------------------------------------------------- */

{
  const notFoundBody = render("/__not_found__");
  const file = join(DIST, "404.html");
  await writeDocument(file, buildDocument(NOT_FOUND_SEO, notFoundBody));
  written += 1;
  console.log(
    `[prerender] ${"(catch-all 404)".padEnd(34)} -> ${"404.html".padEnd(46)} ${notFoundBody.length} bytes`,
  );
}

/* ---------------------------------------------------------------------------
 * 4. sitemap.xml — generated from the same route table
 * ------------------------------------------------------------------------- */

{
  const today = new Date().toISOString().slice(0, 10);
  const urls = SITEMAP_PAGES.map((page) => {
    const parts = [
      `    <loc>${absoluteUrl(page.path)}</loc>`,
      `    <lastmod>${page.lastmod ?? today}</lastmod>`,
    ];
    if (page.changefreq) parts.push(`    <changefreq>${page.changefreq}</changefreq>`);
    if (page.priority) parts.push(`    <priority>${page.priority}</priority>`);
    return `  <url>\n${parts.join("\n")}\n  </url>`;
  }).join("\n");

  const xml =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<!-- Generated by scripts/prerender.mjs from src/lib/seo.ts — do not edit by hand. -->\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    `${urls}\n` +
    "</urlset>\n";

  await writeDocument(join(DIST, "sitemap.xml"), xml);
  console.log(`[prerender] sitemap.xml                       -> ${SITEMAP_PAGES.length} URLs`);
}

/* ---------------------------------------------------------------------------
 * 5. Report / fail the build on a bad render
 * ------------------------------------------------------------------------- */

if (failures.length > 0) {
  console.error("\n[prerender] FAILED — these routes did not produce real HTML:\n");
  for (const failure of failures) console.error(`  • ${failure}`);
  console.error(
    "\n[prerender] Build stopped on purpose: shipping an empty shell is the exact\n" +
      "[prerender] problem this script exists to prevent.\n",
  );
  process.exit(1);
}

console.log(
  `\n[prerender] Done — ${written} HTML documents written to dist/.` +
    (GSC_VERIFICATION
      ? "\n[prerender] Google Search Console tag injected into every document."
      : "\n[prerender] No VITE_GSC_VERIFICATION set — Search Console tag omitted."),
);
