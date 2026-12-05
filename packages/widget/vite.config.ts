import { defineConfig } from "vite";

// Builds one self-contained file, dist/widget.js, served by the API at /widget.js.
export default defineConfig({
  build: {
    lib: { entry: "src/widget.ts", name: "AuraWidget", formats: ["iife"], fileName: () => "widget.js" },
    target: "es2019",
    minify: true,
  },
});
