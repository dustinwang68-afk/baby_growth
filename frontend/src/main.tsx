import React from "react";
import ReactDOM from "react-dom/client";
import { HashRouter } from "react-router-dom";
import App from "./App";
import { AuthProvider } from "./context/AuthContext";
import "./styles/global.css";

// HashRouter (URLs like #/logs) instead of BrowserRouter is deliberate:
// GitHub Pages serves static files with no server-side rewrite, so a
// direct link or refresh on e.g. /baby-growth-app/logs would 404 under
// BrowserRouter. Routes after the # never go to the server at all, so
// every route — including a refresh or a shared link — just works.
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <HashRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </HashRouter>
  </React.StrictMode>
);
