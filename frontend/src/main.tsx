import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";

const container = document.getElementById("root")!;

const tree = (
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Every public route is prerendered to a real HTML file (scripts/prerender.mjs),
// and the prerenderer marks the container with data-prerendered="true". When
// that markup is present we HYDRATE it — attaching listeners to the existing
// DOM instead of throwing it away and re-rendering, which keeps the first paint
// stable (no flash, no layout shift) and preserves the SEO win of shipping real
// HTML.
//
// The /admin route is deliberately shipped as an empty shell (it reads
// localStorage during render, which does not exist in Node), so it lands here
// without the marker and takes the normal client-render path. Same for any
// route that has not been prerendered yet — the app still works, it just
// renders on the client the way it always did.
if (container.dataset.prerendered === "true") {
  ReactDOM.hydrateRoot(container, tree);
} else {
  ReactDOM.createRoot(container).render(tree);
}
