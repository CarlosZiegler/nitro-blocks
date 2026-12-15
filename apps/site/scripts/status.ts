/**
 * Build-time audit of the workspace: derives runtime exports, README readiness, example demos,
 * tests and registered native hosts (separating foundation hosts and Android binding stubs) so
 * the docs never overclaim.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { catalog } from "../src/data/catalog";
import { hasFamilyExports } from "./exports";
import { isPlaceholder } from "./readme";

const repoRoot =
  [join(process.cwd(), "../.."), process.cwd()].find((dir) =>
    existsSync(join(dir, "packages/nitro-blocks/src/catalog.ts")),
  ) ?? join(process.cwd(), "../..");

const sdkSrcDir = join(repoRoot, "packages/nitro-blocks/src");
const componentsDir = join(sdkSrcDir, "components");
const unitTestsDir = join(repoRoot, "packages/nitro-blocks/test");
const demosDir = join(repoRoot, "apps/example/src/demos");
const harnessTestsDir = join(repoRoot, "apps/example/__tests__");
const iosDir = join(repoRoot, "packages/nitro-blocks/ios");
const androidDir = join(repoRoot, "packages/nitro-blocks/android");

export type FamilyStatus = {
  slug: string;
  /** True when the family's `index.ts` exports real runtime values. */
  hasExports: boolean;
  /** True when the family's `README.md` is written (not a placeholder). */
  hasReadme: boolean;
  hasDemo: boolean;
  hasUnitTest: boolean;
  hasHarnessTest: boolean;
};

export type NativeHostAudit = {
  iosComponentHosts: number;
  iosFoundationHosts: number;
  androidComponentHosts: number;
  androidBindingStubs: number;
  androidFoundationHosts: number;
  androidStubNames: string[];
};

function readIfExists(path: string): string | undefined {
  return existsSync(path) ? readFileSync(path, "utf8") : undefined;
}

function walkFiles(dir: string, predicate: (path: string) => boolean): string[] {
  if (!existsSync(dir)) return [];
  const found: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const stats = statSync(full);
    if (stats.isDirectory()) found.push(...walkFiles(full, predicate));
    else if (predicate(full)) found.push(full);
  }
  return found;
}

function indexByClassName(dir: string, ext: string): Map<string, string> {
  const index = new Map<string, string>();
  for (const file of walkFiles(dir, (path) => path.endsWith(ext))) {
    index.set(basename(file, ext), file);
  }
  return index;
}

/**
 * Distinguishes Android Kotlin binding stubs (empty container placeholders whose control renders
 * in JS on Android, such as `HybridNativeColorWell` and `HybridNativeStepper`) from hosts that
 * mount or draw a real Android view/dialog.
 */
function isKotlinBindingStub(source: string): boolean {
  if (/\b(?:minimal\s+android\s+binding|binding\s+stub)\b/i.test(source)) return true;
  if (/\bUnsupportedOperationException\b|\bTODO\s*\(/.test(source)) return true;

  const wrapsBareFrame = /\bprivate\s+val\s+\w+\s*:\s*(?:FrameLayout|View)\b/.test(source);
  const mountsRealWidget =
    /\baddView\s*\(/.test(source) ||
    /\bclass\s+\w+[^{]*:\s*(?:View|FrameLayout|LinearLayout|NitroViewGroup|DialogFragment|Slider|EditText)\b/.test(
      source,
    ) ||
    /\b(?:AlertDialog|DatePickerDialog|PopupMenu|Material\w+|KitEditText|PresentationButton|HorizontalScrollView|RadioGroup|ProgressBar)\b/.test(
      source,
    ) ||
    /\boverride\s+fun\s+(?:onDraw|onTouchEvent|dispatchTouchEvent|afterUpdate)\b/.test(source);

  return wrapsBareFrame && !mountsRealWidget;
}

function isSwiftBindingStub(source: string): boolean {
  return /\b(?:minimal\s+ios\s+binding|binding\s+stub)\b/i.test(source);
}

let cachedNativeHosts: NativeHostAudit | undefined;

export function auditNativeHosts(): NativeHostAudit {
  if (cachedNativeHosts) return cachedNativeHosts;

  // 1. Collect every HybridView class actually registered with the renderer via `registerView(...)`.
  const registeredClasses = new Set<string>();
  const tsFiles = walkFiles(
    sdkSrcDir,
    (path) => (path.endsWith(".ts") || path.endsWith(".tsx")) && !path.endsWith(".nitro.ts"),
  );
  for (const file of tsFiles) {
    const source = readFileSync(file, "utf8");
    if (!source.includes("registerView")) continue;
    for (const match of source.matchAll(/registerView\s*\([\s\S]*?new\s+([A-Za-z_$][\w$]*)\s*\(/g)) {
      if (match[1]) registeredClasses.add(match[1]);
    }
  }

  // 2. Parse `.nitro.ts` HybridView specs (`extends View`) and match them to registered views.
  const swiftFiles = indexByClassName(iosDir, ".swift");
  const kotlinFiles = indexByClassName(androidDir, ".kt");

  let iosComponentHosts = 0;
  let iosFoundationHosts = 0;
  let androidComponentHosts = 0;
  let androidBindingStubs = 0;
  let androidFoundationHosts = 0;
  const androidStubNames: string[] = [];

  for (const specFile of walkFiles(sdkSrcDir, (path) => path.endsWith(".nitro.ts"))) {
    const source = readFileSync(specFile, "utf8");
    const classMatch = source.match(/\bexport\s+declare\s+class\s+([A-Za-z_$][\w$]*)\s+extends\s+View\b/);
    const specClass = classMatch?.[1];
    if (!specClass || !registeredClasses.has(specClass)) continue;

    const isFoundation = specClass === "NativeSemanticsView" || /^NativeMaterial/.test(specClass);
    const iosClass = source.match(/@iOS\s*\([\s\S]*?className\s*:\s*["']([^"']+)["']/)?.[1];
    const androidClass = source.match(/@Android\s*\([\s\S]*?className\s*:\s*["']([^"']+)["']/)?.[1];

    if (iosClass) {
      const swiftPath = swiftFiles.get(iosClass);
      if (swiftPath && !isSwiftBindingStub(readFileSync(swiftPath, "utf8"))) {
        if (isFoundation) iosFoundationHosts += 1;
        else iosComponentHosts += 1;
      }
    }

    if (androidClass) {
      const kotlinPath = kotlinFiles.get(androidClass);
      if (kotlinPath) {
        const kotlinSource = readFileSync(kotlinPath, "utf8");
        if (isFoundation) {
          androidFoundationHosts += 1;
        } else if (isKotlinBindingStub(kotlinSource)) {
          androidBindingStubs += 1;
          androidStubNames.push(androidClass.replace(/^HybridNative/, ""));
        } else {
          androidComponentHosts += 1;
        }
      }
    }
  }

  cachedNativeHosts = {
    iosComponentHosts,
    iosFoundationHosts,
    androidComponentHosts,
    androidBindingStubs,
    androidFoundationHosts,
    androidStubNames: androidStubNames.sort(),
  };
  return cachedNativeHosts;
}

const statusBySlug = new Map<string, FamilyStatus>();

export function familyStatus(slug: string): FamilyStatus {
  const cached = statusBySlug.get(slug);
  if (cached) return cached;

  const hasExports = hasFamilyExports(slug);
  const readme = readIfExists(join(componentsDir, slug, "README.md"));
  const hasReadme = !isPlaceholder(readme);
  const demo = readIfExists(join(demosDir, `${slug}.tsx`));
  const hasDemo = Boolean(demo && !/\bPendingDemo\b/.test(demo));
  const hasUnitTest = existsSync(join(unitTestsDir, `${slug}.test.ts`));
  const hasHarnessTest =
    existsSync(join(harnessTestsDir, `${slug}.harness.tsx`)) ||
    existsSync(join(harnessTestsDir, `${slug}.ios.harness.tsx`));

  const status: FamilyStatus = {
    slug,
    hasExports,
    hasReadme,
    hasDemo,
    hasUnitTest,
    hasHarnessTest,
  };
  statusBySlug.set(slug, status);
  return status;
}

export function workspaceStatus() {
  const families = catalog.map((entry) => ({ entry, status: familyStatus(entry.slug) }));
  const count = (predicate: (item: (typeof families)[number]) => boolean) => families.filter(predicate).length;
  const hosts = auditNativeHosts();

  return {
    total: families.length,
    withExports: count((item) => item.status.hasExports),
    withoutExports: count((item) => !item.status.hasExports),
    withReadme: count((item) => item.status.hasReadme),
    withoutReadme: count((item) => !item.status.hasReadme),
    nativeTotal: count((item) => item.entry.implementation === "native"),
    nativeBuilt: count((item) => item.entry.implementation === "native" && item.status.hasExports),
    composedTotal: count((item) => item.entry.implementation === "composed"),
    composedBuilt: count((item) => item.entry.implementation === "composed" && item.status.hasExports),
    navigationTotal: count((item) => item.entry.implementation === "navigation"),
    navigationBuilt: count((item) => item.entry.implementation === "navigation" && item.status.hasExports),
    withDemo: count((item) => item.status.hasDemo),
    pendingDemos: count((item) => !item.status.hasDemo),
    withUnitTest: count((item) => item.status.hasUnitTest),
    withHarnessTest: count((item) => item.status.hasHarnessTest),
    ...hosts,
  };
}
