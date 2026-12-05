import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// In development the dashboard calls the API through Vite's proxy, so there
// are no CORS issues and the same relative URLs work in production behind
// one domain (e.g. app.example.com/api -> API service).
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:4000",
      "/public": "http://localhost:4000",
      "/widget.js": "http://localhost:4000",
    },
  },
});
