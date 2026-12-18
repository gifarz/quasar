import { defineConfig, Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { nodePolyfills } from "vite-plugin-node-polyfills";

function quasarEdgeDevPlugin(): Plugin {
  return {
    name: "quasar-edge-services",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (
          !req.url ||
          (!req.url.startsWith("/api/mpp") && !req.url.startsWith("/api/sponsor"))
        ) {
          return next();
        }
        try {
          const mod = await import("./public/_worker.js");
          const host = req.headers.host || "localhost:5173";
          const fullUrl = `http://${host}${req.url}`;
          const headers = new Headers();
          for (const [k, v] of Object.entries(req.headers)) {
            if (typeof v === "string") headers.set(k, v);
          }

          let bodyBuf: Buffer | undefined;
          if (req.method === "POST") {
            const chunks: Buffer[] = [];
            for await (const chunk of req) {
              chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
            }
            bodyBuf = Buffer.concat(chunks);
          }

          const webReq = new Request(fullUrl, {
            method: req.method || "GET",
            headers,
            body: bodyBuf ? new Uint8Array(bodyBuf) : undefined,
          });
          const webRes: Response = req.url.startsWith("/api/sponsor")
            ? await mod.handleSponsorRequest(webReq)
            : await mod.handleMppRequest(webReq);

          res.statusCode = webRes.status;
          webRes.headers.forEach((val, key) => res.setHeader(key, val));
          res.end(await webRes.text());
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
    quasarEdgeDevPlugin(),
    nodePolyfills({
      include: ["buffer", "crypto", "stream", "util"],
      globals: { Buffer: true, process: true },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (
            id.includes("@stellar/stellar-base") ||
            id.includes("@stellar/js-xdr")
          ) {
            return "stellar-base";
          }
          if (id.includes("@stellar/stellar-sdk")) {
            return "stellar-sdk";
          }
          if (id.includes("@noble/post-quantum") || id.includes("@noble/hashes")) {
            return "post-quantum";
          }
          if (id.includes("node_modules/react") || id.includes("lucide-react")) {
            return "vendor-ui";
          }
        },
      },
    },
    chunkSizeWarningLimit: 700,
  },
  server: {
    port: 5173,
    fs: {
      allow: ["../.."],
    },
  },
});
