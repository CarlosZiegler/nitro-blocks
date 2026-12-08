import { fileURLToPath } from "node:url";
import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// NITRO_CLOUD_STATE points local D1/R2 at another directory (the iOS proof uses a throwaway one).
const state = process.env.NITRO_CLOUD_STATE;
// NITRO_CLOUD_WRANGLER_CONFIG selects a git-ignored deployment config (for example wrangler.private.jsonc).
const configPath = process.env.NITRO_CLOUD_WRANGLER_CONFIG || undefined;

export default defineConfig({
  // `@/` is the import alias of the Bklit UI chart components (see components.json).
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  // Settings is lazy-loaded. Prebundle its Base UI controls with the rest of the client.
  optimizeDeps: { include: ["@base-ui/react/alert-dialog", "@base-ui/react/checkbox"] },
  plugins: [
    cloudflare({
      configPath,
      viteEnvironment: { name: "ssr" },
      persistState: state ? { path: state } : true,
    }),
    tailwindcss(),
    tanstackStart(),
    react(),
  ],
});
