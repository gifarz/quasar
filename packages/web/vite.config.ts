import { defineConfig, Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { nodePolyfills } from "vite-plugin-node-polyfills";

function quasarMppDevPlugin(): Plugin {
  return {
    name: "quasar-mpp-http402",
    configureServer(server) {
      server.middlewares.use("/api/mpp", async (req, res) => {
        try {
          // Dynamically import the shared Cloudflare Pages _worker.js handler
          const mod = await import("./public/_worker.js");
          const protocol = "http";
          const host = req.headers.host || "localhost:5173";
          const fullUrl = `${protocol}://${host}/api/mpp${req.url && req.url !== "/" ? req.url : ""}`;
          const headers = new Headers();
          for (const [k, v] of Object.entries(req.headers)) {
            if (typeof v === "string") headers.set(k, v);
          }
          const webReq = new Request(fullUrl, {
            method: req.method || "GET",
            headers,
          });
          const webRes: Response = await mod.handleMppRequest(webReq);
          res.statusCode = webRes.status;
          webRes.headers.forEach((val, key) => res.setHeader(key, val));
          const body = await webRes.text();
          res.end(body);
        } catch (err) {
          res.statusCode = 500;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ error: String(err) }));
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    quasarMppDevPlugin(),
    nodePolyfills({
      include: ["buffer", "crypto", "stream", "util"],
      globals: { Buffer: true, process: true },
    }),
  ],
  server: {
    port: 5173,
    fs: {
      allow: ["../.."],
    },
  },
});
