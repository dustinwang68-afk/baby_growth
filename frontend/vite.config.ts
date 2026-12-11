import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// `base: "./"` (relative) makes the production build work unmodified
// whether it's served from a domain root OR a GitHub Pages project path
// like https://user.github.io/repo-name/ — no repo-name-specific config
// needed at build time. The app's routes use HashRouter for the same
// reason (see src/main.tsx): GitHub Pages can't rewrite deep links to
// index.html, and a hash-based route never hits the server at all.
//
// The real backend URL is injected at build time via VITE_API_BASE (see
// src/api/client.ts); in local dev we instead proxy /api and /uploads to
// a backend running on localhost so the frontend can just call relative
// paths without needing VITE_API_BASE set at all.
export default defineConfig({
  base: "./",
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: process.env.VITE_DEV_API_PROXY || "http://localhost:4000",
        changeOrigin: true,
      },
      "/uploads": {
        target: process.env.VITE_DEV_API_PROXY || "http://localhost:4000",
        changeOrigin: true,
      },
    },
  },
  preview: {
    port: 5173,
  },
});
