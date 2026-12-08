import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { fumadocsMdx } from "fumadocs-mdx/vite";
import paths from "./.generated/paths.json" with { type: "json" };
export default defineConfig({
  preview: { host: "127.0.0.1" },
  plugins: [
    fumadocsMdx({ index: { dynamic: false, browser: false } }),
    tanstackStart({
      pages: paths.map((path) => ({ path })),
      prerender: {
        enabled: true,
        autoStaticPathsDiscovery: false,
        crawlLinks: false,
        failOnError: true,
        concurrency: 4,
      },
    }),
    react(),
  ],
});
