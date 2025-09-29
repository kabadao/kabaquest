import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

const isProduction = process.env.NODE_ENV === "production";
const requestedBasePath = process.env.APP_BASE_PATH ?? "/";
const normalizedBasePath = (() => {
  const p = (requestedBasePath || "/").trim();
  if (p === "/") return "/";
  const noEdgeSlashes = p.replace(/^\/+|\/+$/g, "");
  return `/${noEdgeSlashes}/`;
})();

export default defineConfig({
  plugins: [
    react(),
  ],
  base: isProduction ? normalizedBasePath : "/",
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "client", "src"),
      "@shared": path.resolve(import.meta.dirname, "shared"),
      "@assets": path.resolve(import.meta.dirname, "attached_assets"),
    },
  },
  root: path.resolve(import.meta.dirname, "client"),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
  },
  server: {
    fs: {
      strict: true,
      deny: ["**/.*"],
    },
  },
});
