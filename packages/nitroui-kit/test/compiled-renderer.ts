import { createRequire } from "node:module";
import type { ReactNode } from "react";

type HostProps = Record<string, unknown>;

/** System accessibility preferences the compiled tests can change while a tree is mounted. */
export const systemAccessibility = {
  reduceMotion: false,
  reduceTransparency: false,
  listeners: { motion: new Set<() => void>(), transparency: new Set<() => void>() },
  setReduceMotion(next: boolean) {
    this.reduceMotion = next;
    for (const listener of [...this.listeners.motion]) listener();
  },
};
(globalThis as Record<string, unknown>).__kitSystemAccessibility = systemAccessibility;

const accessibilityServiceStub = `
  const system = () => globalThis.__kitSystemAccessibility;
  export class AccessibilityService {
    announce() {}
    isReduceMotionEnabled() { return system().reduceMotion; }
    observeReduceMotion(onChange) {
      system().listeners.motion.add(onChange);
      return () => system().listeners.motion.delete(onChange);
    }
    isReduceTransparencyEnabled() { return system().reduceTransparency; }
    observeReduceTransparency(onChange) {
      system().listeners.transparency.add(onChange);
      return () => system().listeners.transparency.delete(onChange);
    }
  }
`;

// The C++ samples store: records what a chart sends.
const chartSamplesStoreStub = `
  let handles = 0;
  export class ChartSamplesStore {
    handle = ++handles;
    crossThreadCalls = 0;
    series = [];
    setCapacity(capacity) { this.capacity = capacity; }
    setSeriesCount(count) { this.seriesCount = count; }
    setSpacing(seconds) { this.spacing = seconds; }
    replace(series, samples) { this.series[series] = [...new Float64Array(samples)]; }
    append(series, samples) { this.series[series] = [...(this.series[series] ?? []), ...new Float64Array(samples)]; }
    appendAt(series, times, samples) { this.append(series, samples); }
  }
`;

type Stubs = Record<string, string>;

export interface CompileForRenderTestOptions {
  /** Toggle the React Compiler transform (default: on). The kit must mount in both modes. */
  reactCompiler?: boolean;
  /** Swap module stubs, e.g. `nitro-ui-core` for an Android `Platform`. */
  adjustStubs?: (stubs: Stubs) => Stubs;
}

/**
 * Use the same compiler as the harness, with real React hooks and in-memory native hosts.
 */
export async function compileForRenderTest<Exports>(entry: string, options: CompileForRenderTestOptions = {}) {
  const { reactCompiler: reactCompilerEnabled = true, adjustStubs } = options;
  const require = createRequire(import.meta.url);
  const fromExample = createRequire(new URL("../../../apps/example/package.json", import.meta.url));
  const fromHarness = createRequire(fromExample.resolve("nitro-ui-harness/package.json"));
  const fromRenderer = createRequire(require.resolve("nitro-ui-renderer/package.json"));
  const { build } = await import(fromHarness.resolve("rolldown"));
  const { reactCompiler } = await import(fromHarness.resolve("nitro-ui-bundler/internal"));
  const createReconciler = fromRenderer("react-reconciler");
  const { DefaultEventPriority } = fromRenderer("react-reconciler/constants");

  const defaultStubs: Stubs = {
    "nitro-ui-core": `
      export const Platform = { OS: "ios" };
    `,
    "nitro-links": `
      export const Linking = { openURL: async () => {} };
    `,
    "nitro-ui-glass": `
      export const isLiquidGlassSupported = false;
      export const LiquidGlassView = ({ children }) => children;
      export const LiquidGlassContainerView = LiquidGlassView;
    `,
    "nitro-ui-renderer/hybrids": "export const ImageFactory = { loadFromSymbol: (symbol) => ({ symbol }) };",
    "nitro-ui-renderer": `
      import { createContext, useImperativeHandle, useLayoutEffect, useState } from "react";
      // A View with a ref hands out a stand-in. The frame is zero-sized so measurement-driven
      // layouts (FoldAwareSplit) fall back to the window, and overlays that drive their own
      // geometry (Autocomplete) still see a bound anchor.
      export const View = ({ ref, children }) => {
        const [view] = useState(() => ({
          getFrame: () => ({ x: 0, y: 0, width: 0, height: 0 }),
          getFrameInWindow: () => ({ x: 0, y: 0, width: 0, height: 0 }),
          setTranslation() {},
          setScale() {},
          animate(duration, curve, change) { change(); return { startAnimation() {}, stopAnimation() {} }; },
          animateSpring(duration, damping, change) { change(); return { startAnimation() {}, stopAnimation() {} }; },
        }));
        useImperativeHandle(ref, () => view, [view]);
        return children;
      };
      export const ScrollView = ({ children }) => children;
      export const ScrollViewContent = ({ children }) => children;
      export const ViewControllerContext = createContext(undefined);
      const viewport = {
        view: { getFrame: () => globalThis.__kitViewport ?? { x: 0, y: 0, width: 390, height: 844 } },
        addOnSizeChangedListener: (listener) => {
          (globalThis.__kitViewportListeners ??= new Set()).add(listener);
          return { remove: () => globalThis.__kitViewportListeners.delete(listener) };
        },
      };
      export const useRootContext = () => viewport;
      const insets = { top: 0, right: 0, bottom: 0, left: 0 };
      export const useSafeAreaInsets = () => insets;
      export const useKeyboardInset = () => 0;
      const recordHost = (name) => (props) => {
        useLayoutEffect(() => {
          const view = {};
          nativeViews.set(view, { name, props });
          return () => { nativeViews.delete(view); };
        }, [props]);
        return null;
      };
      export const Text = recordHost("Text");
      export const Image = recordHost("Image");
      export const viewPropsSetters = {};
      export const Application = { supportsShadows: false };
      export const AnimationCurve = { Linear: 0, EaseIn: 1, EaseOut: 2, EaseInOut: 3 };
      export const processColor = (color) => color;
      export const nativeViews = new Map();
      export const registerView = (name, create, setters) => ({ ref, ...props }) => {
        const [view] = useState(create);
        useImperativeHandle(ref, () => view, [view]);
        useLayoutEffect(() => {
          for (const [key, setter] of Object.entries(setters)) setter(view, props[key]);
          nativeViews.set(view, { name, props });
          return () => { nativeViews.delete(view); };
        });
        return props.children;
      };
    `,
  };
  const stubs = adjustStubs ? adjustStubs(defaultStubs) : defaultStubs;
  const { output: [bundle] } = await build({
    input: "compiled-render-test",
    external: /^react(?:\/|$)/,
    plugins: [reactCompilerEnabled && reactCompiler(), {
      name: "test-native-stubs",
      resolveId(source: string) {
        if (source.endsWith(".nitro")) return `\0${source}`;
        if (source === "compiled-render-test" || Object.hasOwn(stubs, source)) {
          return `\0${source}`;
        }
      },
      load(id: string) {
        if (id === "\0compiled-render-test") {
          return `${entry}
            export { nativeViews } from "nitro-ui-renderer";
          `;
        }
        // The NitroUI bundler packages imported images; the test only needs a stand-in loader.
        if (id.endsWith(".svg")) return `export default ${JSON.stringify(id)};`;
        if (id.startsWith("\0") && id.endsWith(".nitro")) {
          const className = id.slice(Math.max(1, id.lastIndexOf("/") + 1), -".nitro".length);
          if (className === "AccessibilityService") return accessibilityServiceStub;
          if (className === "ChartSamplesStore") return chartSamplesStoreStub;
          // Enough of a native view for kit code that animates its own hosts; animations end at once.
          // Haptics and other services record their calls so a test can count them.
          return `export class ${className} {
            opacity = 1;
            translation = { x: 0, y: 0, z: 0 };
            setValue(value) { this.value = value; }
            focus() { this.focused = true; return true; }
            blur() { this.focused = false; return true; }
            setTranslation(x, y, z) { this.translation = { x, y, z }; }
            getFrame() { return { x: 0, y: 0, width: 0, height: 0 }; }
            animate(duration, curve, change) { return this.animateSpring(duration, 1, change); }
            animateSpring(duration, damping, change) {
              return { startAnimation() { change(); }, stopAnimation() {} };
            }
            impact(style) { recordNativeCall("impact:" + style); }
            selection() { recordNativeCall("selection"); }
            notify(type) { recordNativeCall("notify:" + type); }
            samplesChanged() {}
            sampleSummary() { return []; }
            sampleAt() { return Number.NaN; }
            snapTo(index, animated) { recordNativeCall("snapTo:" + index + ":" + animated); }
          }`;
        }
        return stubs[id.slice(1)];
      },
    }],
    cwd: import.meta.dir,
    output: { format: "cjs" },
    write: false,
  });
  const compiled = { exports: {} };
  const nativeCalls: string[] = [];
  const recordNativeCall = (call: string) => { nativeCalls.push(call); };
  new Function("require", "module", "exports", "recordNativeCall", bundle.code)(
    require, compiled, compiled.exports, recordNativeCall,
  );

  const { nativeViews, ...components } = compiled.exports as Exports & {
    nativeViews: ReadonlyMap<object, { name: string; props: HostProps }>;
  };
  let priority = DefaultEventPriority;
  const renderer = createReconciler({
    getRootHostContext: () => ({}),
    prepareForCommit: () => null,
    resetAfterCommit() {},
    getCurrentUpdatePriority: () => priority,
    setCurrentUpdatePriority: (next: number) => { priority = next; },
    resolveUpdatePriority: () => priority,
    resolveEventTimeStamp: () => performance.now(),
    resolveEventType: () => null,
    trackSchedulerEvent() {},
    supportsMicrotasks: true,
    scheduleMicrotask: queueMicrotask,
    scheduleTimeout: setTimeout,
    cancelTimeout: clearTimeout,
    noTimeout: -1,
  });
  const flush = <Result>(update: () => Result): Result => renderer.flushSyncFromReconciler(update);
  const throwError = (error: unknown) => { throw error; };
  const root = renderer.createContainer({}, 1, null, false, null, "", throwError, throwError, throwError, null);
  const render = (node: ReactNode) => {
    flush(() => renderer.updateContainer(node, root));
  };
  const nativeProps = (name: string, label?: string) =>
    [...nativeViews.values()].find((view) =>
      view.name === name && (label === undefined || view.props.label === label),
    )?.props;

  const nativeValue = (name: string) => {
    for (const [view, host] of nativeViews) {
      if (host.name === name && "value" in view) return view.value;
    }
  };

  const nativeHosts = (name: string) =>
    [...nativeViews.values()].filter((view) => view.name === name).map((view) => view.props);

  /** Native calls from this renderer since the last read. */
  const takeNativeCalls = () => nativeCalls.splice(0);

  return { components, render, flush, nativeProps, nativeValue, nativeHosts, takeNativeCalls };
}
