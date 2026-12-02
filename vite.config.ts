import { defineConfig } from "vite";
import path from "node:path";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  envDir: path.resolve(__dirname, ".."),
  envPrefix: ["VITE_APP_", "VITE_FEATURE_", "VITE_POWER_", "VITE_SHAREPOINT", "VITE_WORKBOOK", "VITE_SUPABASE"],
  server: {
    host: true,
    allowedHosts: true,
    proxy: {
      "/api": "http://127.0.0.1:8787",
    },
  },
  preview: {
    host: true,
    allowedHosts: true,
    proxy: {
      "/api": "http://127.0.0.1:8787",
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  worker: {
    format: "es",
  },
});
