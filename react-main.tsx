import { StrictMode } from "react"; // TEMPORARY (Demo 1): wrapper that double-calls components in dev
import { createRoot } from "react-dom/client";
import App from "./App";
import { HashRouter } from "react-router";
// CHANGED (Exercise 7, Demo 6): loadBookmarksFromStorage is no longer imported.
// CHANGED: the 3 old loaders (core, evidence, timeline) are no longer imported.

// The ONE allowed place that touches the page directly: React needs a start element.
const rootElement = document.getElementById("react-root");
if (!rootElement) throw new Error("#react-root not found in react.html");

const root = createRoot(rootElement);

// CHANGED (Exercise 7, Demo 6): bookmarks are no longer read from localStorage here.
// They are shared between tabs now and come from the WebSocket server
// (BookmarkProvider -> useWorkspaceSocket -> "workspace-state").

// CHANGED: the app is drawn right away. Before, we waited here until 3 loaders had
// finished (the "pending" counter and "Loading case data…"). Now every page fetches
// its own data from the backend inside a useEffect, so nothing has to wait.
// HashRouter must wrap the whole app so every component can read the URL.
// StrictMode (TEMPORARY, Demo 1) wraps everything so React double-calls each component.
root.render(
  <StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </StrictMode>,
);
