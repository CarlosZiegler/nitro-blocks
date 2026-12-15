import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { unstable_dev } from "wrangler";

const failures = [];

async function check(command, args) {
  const script = args.find((arg) => arg.startsWith("scripts/"));
  console.log(`\nChecking ${script}`);
  const child = spawn(command, args, { stdio: "inherit" });
  const status = await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", (code, signal) => resolve(signal ?? code));
  }).catch((error) => error.message);
  if (status !== 0) failures.push(`${script} (${status})`);
}

await check("bun", ["test", "scripts/catalog-filter.test.ts", "scripts/worker.test.ts"]);
await check("bun", ["scripts/check-changelog.ts"]);
await check("bun", ["scripts/check-community.ts"]);
await check("bun", ["scripts/check-icons.ts"]);
await check("python3", ["scripts/check-i18n.py"]);
await check("python3", ["scripts/check-links.py"]);
await check("python3", ["scripts/check-snippets.py"]);

const scratch = await mkdtemp(join(tmpdir(), "nitroui-site-check-"));
try {
  const worker = await unstable_dev("./worker/index.ts", {
    config: "wrangler.jsonc",
    ip: "127.0.0.1",
    port: 0,
    local: true,
    persist: false,
    inspect: false,
    logLevel: "error",
    experimental: { disableDevRegistry: true, disableExperimentalWarning: true, watch: false },
  });
  try {
    const url = `http://${worker.address}:${worker.port}`;
    const legacy = await fetch(url + "/docs/build-in-ci/", { redirect: "manual" });
    const location = legacy.headers.get("location");
    const target = location && new URL(location, url).href;
    if (legacy.status !== 301 || target !== url + "/docs/publish-your-app/") {
      failures.push(`Legacy CI guide redirect (${legacy.status} to ${location})`);
    }
    await check("python3", ["scripts/check-worker.py", url]);
    await check("node", ["scripts/check-catalog.mjs", url]);
    await check("node", ["scripts/check-search.mjs", url]);
    await check("node", ["scripts/check-landing-motion.mjs", url]);
    await check("node", ["scripts/check-component-layout.mjs", url]);
    await check("node", ["scripts/check-contrast.mjs", url, join(scratch, "contrast.json")]);
  } finally {
    await worker.stop();
  }
} finally {
  await rm(scratch, { recursive: true, force: true });
}

if (failures.length) {
  console.error(`Failed site checks: ${failures.join(", ")}`);
  process.exitCode = 1;
}
