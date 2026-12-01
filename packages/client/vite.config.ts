import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The app: `pnpm dev` serves it against the server, and `vite build` makes
// the build the server serves (Dockerfile, docs/hosting.md).
// The server, as it is reached through this one: the Host header stays
// localhost:5173 (a string target would rewrite it), since the server builds
// the URLs it gives AI assistants (OAuth, server oauth.ts) from it.
const server = { target: process.env.SERVER_URL ?? "http://localhost:8787", changeOrigin: false };

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname, "src"),
    },
  },
  server: {
    port: 5173,
    // The server is same-origin with the client (session cookies): forward
    // its paths (coder API, researcher API, admin API, login) to it.
    proxy: {
      "^/api(/|\\?|$)": server,
      // OAuth discovery for AI assistants (server oauth.ts): at the origin's root
      "^/\\.well-known/(oauth-|openid-)": server,
    },
  },
});
