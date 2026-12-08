export const cloudScreenshots = {
  overview: "Nitro Cloud overview with build, update and launch health summaries.",
  builds: "Nitro Cloud build history with iOS and Android results.",
  adoption: "Nitro Cloud update detail with the adoption funnel and rollback counts.",
  health: "Nitro Cloud launch health with failed launches, fallbacks and rollbacks.",
  crashes: "Nitro Cloud crash groups with event and install counts.",
  projects: "Nitro Cloud project switcher listing the demo projects.",
  "create-project": "New project dialog in Nitro Cloud.",
  "build-detail": "Nitro Cloud build detail showing individual build phases.",
  updates: "Nitro Cloud channel publications with an example rollback.",
  "crash-detail": "Nitro Cloud crash detail with a symbolicated JavaScript stack.",
  settings: "Nitro Cloud app settings with public ingest keys and OTA configuration.",
  tokens: "Nitro Cloud project token creation and revocation controls.",
  "token-reveal": "The project token is shown once after creation. Its value is redacted.",
  "account-tokens": "Nitro Cloud account automation token settings.",
  mcp: "Local MCP client session listing the tools available to a project administrator.",
} as const;

export const cloudGalleryScreens = ["overview", "builds", "adoption", "health", "crashes"] as const;

export type CloudScreen = keyof typeof cloudScreenshots;
export type CloudTheme = "light" | "dark";

export function cloudScreenshotPath(screen: CloudScreen, theme: CloudTheme, size: "desktop" | "mobile") {
  return `/cloud-screenshots/${screen}-${theme}-${size}.webp`;
}
