import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  server: { port: 5183, strictPort: true, host: "127.0.0.1" },
  // The engine is WebKit on Linux and macOS. Files load from disk, so bundle size does not matter.
  build: { target: "safari17", chunkSizeWarningLimit: 3000 },
});
