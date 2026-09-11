import { resolve } from "node:path";
import { defineConfig, type Plugin, type ViteDevServer } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

/**
 * In production, apps/api/src/main.ts answers /ph and /ph/<code> with
 * ph.html. Vite's dev server knows nothing about that rule — it serves
 * ph.html at /ph.html and 404s the paths the QR code actually points at — so
 * the rule is mirrored here.
 *
 * Rewriting rather than responding: handing the request back to Vite as
 * /ph.html keeps the whole dev pipeline (module graph, HMR, the React
 * refresh preamble) working exactly as it does for index.html. Reading the
 * file and sending it would skip all three and the page would not hot-reload.
 */
const parentPortalDevRoute = {
  name: "benhai-parent-portal-dev-route",
  configureServer(server: ViteDevServer) {
    server.middlewares.use((req, _res, next) => {
      const path = (req.url ?? "").split("?")[0];
      if (path === "/ph" || path.startsWith("/ph/")) req.url = "/ph.html";
      next();
    });
  },
} satisfies Plugin;

export default defineConfig({
  plugins: [
    parentPortalDevRoute,
    react(),
    VitePWA({
      registerType: "prompt",
      /**
       * MANUAL REGISTRATION, because there are now two HTML entries and only
       * one of them may have a service worker.
       *
       * The default ("auto") injects registerSW.js into EVERY entry, which
       * would install the catechist app's service worker onto the phone of
       * any parent who scanned a QR code — caching an app shell they will
       * never open, on a page they read twice a year. src/main.tsx now calls
       * registerSW() itself; src/parent/main.tsx deliberately does not.
       */
      injectRegister: null,
      manifest: {
        name: "EYM - Ben Hai Chapter",
        short_name: "EYM - Ben Hai",
        lang: "vi",
        start_url: "/",
        display: "standalone",
        background_color: "#ffffff",
        theme_color: "#ffffff",
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,ico,png,svg,woff2}"],
        // The parent portal is not part of the catechist app and must not be
        // precached into it — a phone would carry a copy of a page it will
        // never open, and refresh it on every deploy.
        globIgnores: ["ph.html", "assets/parent-*.js"],
        // Do NOT cache the API: attendance data is owned by Dexie, not by the
        // service worker. Mixing the two cache layers produces bugs that are
        // very hard to track down.
        // /ph is denied for the same reason as /api, one step removed: an
        // already-installed catechist service worker would otherwise answer a
        // /ph navigation out of its own cache and serve the catechist app's
        // index.html — the install-gate screen — to somebody holding a slip.
        navigateFallbackDenylist: [/^\/api/, /^\/ph/],
      },
    }),
  ],
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        // The parent portal. A second entry rather than a route: everything
        // App.tsx does before it renders — the iOS install gate above all —
        // is wrong for somebody who scanned a QR code. See ph.html.
        parent: resolve(__dirname, "ph.html"),
      },
    },
  },

  server: {
    port: 5173,
    proxy: { "/api": "http://localhost:3000" },
    allowedHosts: ["gumball-punctual-flip.ngrok-free.dev"],
  },
});
