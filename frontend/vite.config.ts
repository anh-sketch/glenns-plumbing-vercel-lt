import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { resolve } from "path";
import { renderHead } from "./src/lib/head";
import { getPageSeo } from "./src/lib/seo";

/** Matches the placeholder block in index.html that carries the dev fallback. */
const HEAD_MARKER = /<!--app-head-->[\s\S]*?<!--\/app-head-->/;

/**
 * Give the DEV SERVER the same per-route <head> that production ships.
 *
 * `vite dev` serves one index.html for every URL, so without this every dev
 * route returns the template's fallback <title> — which is exactly the
 * "every page shows the homepage title" bug, reproduced locally. It also means
 * `curl localhost` cannot be used to check SEO, because the answer is always
 * wrong in the same way.
 *
 * This reuses renderHead() and getPageSeo() verbatim — the same functions
 * scripts/prerender.mjs calls at build time — so dev and production cannot
 * drift. It is `apply: "serve"` only: production HTML is written by the
 * prerenderer, which does this itself.
 */
function devSeoHead(): Plugin {
  return {
    name: "gp-dev-seo-head",
    apply: "serve",
    transformIndexHtml: {
      order: "pre",
      handler(html, ctx) {
        // originalUrl is the URL the browser asked for, before the SPA
        // fallback rewrote it to /index.html. Strip query and hash.
        const pathname = (ctx.originalUrl ?? "/").split(/[?#]/)[0];
        return html.replace(HEAD_MARKER, renderHead(getPageSeo(pathname)).trimStart());
      },
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), devSeoHead()],
  resolve: {
    alias: {
      "@": resolve(__dirname, "./src"),
    },
  },
  server: {
    host: true, // lắng nghe trên 0.0.0.0 để truy cập qua IP máy chủ
    proxy: {
      // Chuyển /api về backend Express (cùng origin -> không lo CORS)
      "/api": {
        target: "http://localhost:4000",
        changeOrigin: true,
      },
    },
  },
});
