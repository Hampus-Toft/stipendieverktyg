import { defineConfig } from "vite";

// Tauri expects a fixed dev-server port and serves the built files from dist/.
export default defineConfig({
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  envPrefix: ["VITE_", "TAURI_ENV_"],
  build: {
    target: "es2022",
    outDir: "dist",
    // OpenCV.js alone is ~10 MB; it is split out and only loaded for paper scans.
    chunkSizeWarningLimit: 16000,
  },
  optimizeDeps: { exclude: ["zxing-wasm"] },
});
