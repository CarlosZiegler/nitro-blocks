import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  composeSourceMaps,
  countMappings,
  crashLimits,
  createLookup,
  decodeMappings,
  encodeMappings,
  eventSchemaVersion,
  flattenIndexMap,
  groupingKey,
  ingestEnvelope,
  ingestLimits,
  isFatalCrash,
  parseEvents,
  parseHermesStack,
  relativizeSources,
  scrubCrashMessage,
  maxSourceMapBytes,
  maxSourceMapSegments,
  sourceMapFits,
  sourceMapUpload,
  uuidv7,
  type SourceMapV3,
  mappingsFit,
  maxSourceMapLines,
  measureSourceMap,
} from "../src/index.ts";

const now = Date.parse("2026-12-04T12:00:00Z");

const crashEvent = (overrides: Record<string, unknown> = {}) => ({
  eventId: uuidv7(now),
  sessionId: uuidv7(now - 60_000),
  type: "crash",
  at: new Date(now - 30_000).toISOString(),
  crash: {
    kind: "js_fatal",
    exception: { type: "TypeError" },
    message: "undefined is not a function",
    frames: [{ type: "js", function: "render", file: "main.hbc", line: 1, column: 772060 }],
    bundle: { source: "ota", updateId: uuidv7(now - 86_400_000) },
  },
  ...overrides,
});

describe("crash events", () => {
  test("schema 2 adds the device model and keeps accepting schema 1", () => {
    expect(eventSchemaVersion).toBe(2);
    const envelope = {
      schema: 2,
      sdk: { name: "nitro-observe", version: "0.2.0" },
      app: { appId: "dev.example", platform: "android", version: "1.0.0", buildNumber: "7" },
      device: { osVersion: "16", model: "Pixel 7a" },
      installId: crypto.randomUUID(),
      sentAt: new Date(now).toISOString(),
      events: [crashEvent()],
    };
    expect(ingestEnvelope.parse(envelope).device.model).toBe("Pixel 7a");
    expect(ingestEnvelope.safeParse({ ...envelope, schema: 1, device: { osVersion: "16" } }).success).toBe(true);
    expect(ingestEnvelope.safeParse({ ...envelope, schema: 3 }).success).toBe(false);
    // A model is a hardware class, never a free-form name.
    expect(ingestEnvelope.safeParse({ ...envelope, device: { osVersion: "16", model: "Ana's phone\n" } }).success).toBe(false);
    expect(ingestEnvelope.safeParse({ ...envelope, device: { osVersion: "26.5", model: "iPhone16,2" } }).success).toBe(true);
  });

  test("crash payload is required on crash events only, and capped per batch", () => {
    const tooMany = Array.from({ length: ingestLimits.maxCrashesPerBatch + 2 }, () => crashEvent());
    const result = parseEvents(
      [
        crashEvent(),
        crashEvent({ crash: undefined }),
        { ...crashEvent(), type: "ota_ready" },
        crashEvent({ crash: { kind: "segfault", frames: [] } }),
        ...tooMany,
      ],
      now,
    );
    expect(result.accepted.length).toBe(ingestLimits.maxCrashesPerBatch);
    expect(result.rejected).toEqual([1, 2, 3, 13, 14, 15]);
    expect(result.accepted[0]!.crash!.attributed).toBe(true);
  });

  test("frames are bounded", () => {
    const frames = Array.from({ length: crashLimits.maxFrames + 1 }, () => ({ type: "native", image: "NitroUI", offset: 1 }));
    const result = parseEvents([crashEvent({ crash: { kind: "native_crash", frames } })], now);
    expect(result.rejected).toEqual([0]);
  });

  test("fatal kinds decide crash-free numbers", () => {
    expect(isFatalCrash("native_crash")).toBe(true);
    expect(isFatalCrash("js_fatal")).toBe(true);
    expect(isFatalCrash("anr")).toBe(true);
    expect(isFatalCrash("js_error")).toBe(false);
    expect(isFatalCrash("hang")).toBe(false);
    expect(isFatalCrash("low_memory")).toBe(false);
  });

  test("messages are scrubbed and capped", () => {
    const scrubbed = scrubCrashMessage(
      "User ana@example.com 4111111111111111 failed https://api.example/v1?token=x id 0b9a2c7e-6a57-4c0b-9f1e-3d3c0b3b9d11 /Users/someone/x\nnext",
    );
    expect(scrubbed).toBe("User [email] [n] failed https://api.example/v1?[query] id [id] /Users/~/x next");
    expect(scrubCrashMessage("x".repeat(1000)).length).toBe(crashLimits.maxMessageLength);
    expect(scrubCrashMessage("Error code 404")).toBe("Error code 404");
  });

  test("Hermes stacks become frames with base names only", () => {
    const frames = parseHermesStack(
      [
        "Error: boom",
        "    at inner (address at file:///var/containers/Bundle/Application/0B9A/NitroUI.app/main.hbc:1:772060)",
        "    at anonymous (native)",
        "    at outer (main.js:12:3)",
        "    at address at /data/user/0/dev.example/files/main.hbc:1:10",
        "garbage",
      ].join("\n"),
    );
    expect(frames).toEqual([
      { type: "js", function: "inner", file: "main.hbc", line: 1, column: 772060 },
      { type: "js", function: "anonymous" },
      { type: "js", function: "outer", file: "main.js", line: 12, column: 3 },
      { type: "js", file: "main.hbc", line: 1, column: 10 },
    ]);
  });

  test("grouping ignores line numbers and prefers in-app frames", () => {
    const a = groupingKey("js_fatal", "TypeError", [
      { type: "js", function: "x", source: { file: "node_modules/react/index.js", line: 1, column: 0, name: "render" } },
      { type: "js", function: "y", source: { file: "src/App.tsx", line: 10, column: 2, name: "onPress" } },
    ]);
    const b = groupingKey("js_error", "TypeError", [
      { type: "js", function: "x", source: { file: "node_modules/react/index.js", line: 99, column: 0, name: "render" } },
      { type: "js", function: "y", source: { file: "src/App.tsx", line: 20, column: 5, name: "onPress" } },
    ]);
    expect(a).toBe(b);
    expect(a).toBe("js\nTypeError\ny@src/App.tsx");
    // Hermes' own function name wins over the identifier the map names at that position.
    expect(
      groupingKey("js_error", "Error", [{ type: "js", function: "anonymous", source: { file: "src/a.ts", line: 1, column: 0, name: "save" } }]),
    ).toBe("js\nError\nsave@src/a.ts");
    expect(groupingKey("native_crash", "EXC_BAD_ACCESS", [{ type: "native", image: "NitroUI", offset: 42 }])).toBe(
      "native_crash\nEXC_BAD_ACCESS\nNitroUI+42",
    );
  });
});

describe("source maps", () => {
  test("mappings round-trip through decode and encode", () => {
    const mappings = "AAAA,SAASA,GAAG;;AACA,EAAE,CAAC,KAAK;AAEH";
    expect(encodeMappings(decodeMappings(mappings))).toBe(mappings);
  });

  test("the lookup matches the decoded mappings", () => {
    const mappings = "AAAA,SAASA,GAAG;;AACA,EAAE,CAAC,KAAK;AAEH";
    const map: SourceMapV3 = { version: 3, sources: ["a.ts"], names: ["x", "y"], mappings };
    const lookup = createLookup(map);
    decodeMappings(mappings).forEach((segments, line) => {
      for (const segment of segments) {
        expect(lookup.find(line + 1, segment[0])).toEqual({
          file: "a.ts",
          line: segment[2]! + 1,
          column: segment[3]!,
          ...(segment.length === 5 ? { name: map.names![segment[4]]! } : {}),
        });
      }
    });
    expect(lookup.find(2, 0)).toBeUndefined();
    expect(lookup.find(9, 0)).toBeUndefined();
    const tables = countMappings(mappings).segments * 20 + (countMappings(mappings).lines + 1) * 4;
    // The sources and names the lookup keeps count too: a header and two bytes per unit each.
    expect(lookup.bytes).toBe(tables + (24 + 2 * 4) + (24 + 2) * 2);
    expect(measureSourceMap(map)).toEqual({ ...countMappings(mappings), bytes: lookup.bytes });
  });

  test("the Cloud's limits apply only to lookups that ask for them", () => {
    // The bundler's uncomposed map can have more segments than the Cloud stores; composing it locally must work.
    const dense = { version: 3 as const, sources: ["a.ts"], mappings: "AAAA,CAAA,CAAA" };
    expect(createLookup(dense).find(1, 2)?.file).toBe("a.ts");
    expect(() => createLookup(dense, { maxSegments: 2 })).toThrow();
    const tall = { version: 3 as const, sources: ["a.ts"], mappings: ";;AAAA" };
    expect(createLookup(tall).find(3, 0)?.file).toBe("a.ts");
    expect(() => createLookup(tall, { maxLines: 2 })).toThrow();
    expect(mappingsFit({ lines: maxSourceMapLines, segments: maxSourceMapSegments })).toBe(true);
    expect(mappingsFit({ lines: maxSourceMapLines + 1, segments: 0 })).toBe(false);
    expect(mappingsFit({ lines: 1, segments: maxSourceMapSegments + 1 })).toBe(false);
  });

  test("a one-field segment ends the mapped code before it", () => {
    // Column 0 maps to a.ts:1, column 10 starts unmapped wrapper code, column 20 maps again.
    const lookup = createLookup({ version: 3, sources: ["a.ts"], mappings: "AAAA,U,UAEA" });
    expect(lookup.find(1, 5)?.line).toBe(1);
    expect(lookup.find(1, 12)).toBeUndefined();
    expect(lookup.find(1, 25)?.line).toBe(3);
  });

  test("mappings are counted and validated without decoding", () => {
    expect(countMappings("AAAA,SAASA,GAAG;;AACA,EAAE,CAAC,KAAK;AAEH")).toEqual({ lines: 4, segments: 8 });
    expect(countMappings("")).toEqual({ lines: 1, segments: 0 });
    expect(() => countMappings("AA!A")).toThrow();
    // A value cut after a continuation digit.
    expect(() => countMappings("AAAg")).toThrow();
    expect(() => countMappings("Ag,A")).toThrow();
  });

  test("uploads over the Cloud's limits are recognized before sending", () => {
    const upload = {
      schema: 1 as const,
      appId: "dev.example.app",
      platform: "ios" as const,
      bundleSha256: "a".repeat(64),
      kind: "hermes-bytecode" as const,
      map: { version: 3 as const, sources: ["a.ts"], names: [], mappings: "AAAA" },
    };
    expect(sourceMapFits(upload)).toBe(true);
    expect(sourceMapFits({ ...upload, map: { ...upload.map, mappings: "A,".repeat(maxSourceMapSegments + 1).slice(0, -1) } })).toBe(false);
    expect(sourceMapFits({ ...upload, map: { ...upload.map, sources: ["x".repeat(maxSourceMapBytes)] } })).toBe(false);
    expect(sourceMapFits({ ...upload, map: { ...upload.map, mappings: ";".repeat(maxSourceMapLines) } })).toBe(false);
    expect(sourceMapFits({ ...upload, map: { ...upload.map, mappings: ";".repeat(maxSourceMapLines - 1) } })).toBe(true);
  });

  test("index maps flatten with their line offsets", () => {
    const chunk: SourceMapV3 = { version: 3, sources: ["src/App.tsx"], names: ["App"], mappings: "AAAAA;AACA" };
    const flat = flattenIndexMap({
      version: 3,
      sections: [
        { offset: { line: 3, column: 0 }, map: chunk },
        { offset: { line: 10, column: 0 }, map: { ...chunk, sources: ["src/other.ts"] } },
      ],
    });
    const lookup = createLookup(flat);
    expect(lookup.find(4, 0)).toEqual({ file: "src/App.tsx", line: 1, column: 0, name: "App" });
    expect(lookup.find(5, 7)).toEqual({ file: "src/App.tsx", line: 2, column: 0 });
    expect(lookup.find(11, 0)?.file).toBe("src/other.ts");
    expect(lookup.find(1, 0)).toBeUndefined();
  });

  test("a hermesc map composes with the bundle map", () => {
    // Written by hermesc -O -g0 -output-source-map for a seven-line file (one function per line pair).
    const hermes = JSON.parse(readFileSync(new URL("./fixture-hermes.hbc.map", import.meta.url), "utf8")) as SourceMapV3;
    // main.js line N comes from src/orig.ts line N + 100.
    const bundle: SourceMapV3 = {
      version: 3,
      sources: ["/Users/someone/app/src/orig.ts"],
      names: [],
      mappings: "AAoGA;AACA;AACA;AACA;AACA;AACA;AACA",
    };
    const composed = relativizeSources(composeSourceMaps(hermes, bundle), "/Users/someone/app");
    expect(composed.sources).toEqual(["src/orig.ts"]);
    const lookup = createLookup(composed);
    const hermesLookup = createLookup(hermes);
    // Every bytecode offset that hermesc mapped resolves to the original line + 100.
    for (const segment of decodeMappings(hermes.mappings)[0]!) {
      const direct = hermesLookup.find(1, segment[0])!;
      expect(lookup.find(1, segment[0])).toMatchObject({ file: "src/orig.ts", line: direct.line + 100 });
    }
  });

  test("names that are code text are dropped from the composed map", () => {
    const hermes: SourceMapV3 = { version: 3, sources: ["main.js"], mappings: "AAAA,EAAA" };
    const bundle: SourceMapV3 = {
      version: 3,
      sources: ["src/a.ts"],
      names: ["(pressed: boolean) => {\n  run()\n}"],
      mappings: "AAAAA",
    };
    const composed = composeSourceMaps(hermes, bundle);
    expect(composed.names).toEqual([]);
    expect(createLookup(composed).find(1, 2)).toEqual({ file: "src/a.ts", line: 1, column: 0 });
  });

  test("absolute paths never leave the machine", () => {
    const map = relativizeSources(
      {
        version: 3,
        sources: ["/Users/ana/work/app/node_modules/react/cjs/react.js", "/opt/x/y/z.ts", "../src/a.ts", null],
        sourcesContent: ["secret"],
        mappings: "",
      },
      "/Users/ana/work/app/apps/example",
    );
    expect(map.sources).toEqual(["node_modules/react/cjs/react.js", "external/y/z.ts", "src/a.ts", null]);
    expect("sourcesContent" in map).toBe(false);
  });

  test("upload metadata is validated", () => {
    const upload = {
      schema: 1,
      appId: "dev.example",
      platform: "ios",
      bundleSha256: "a".repeat(64),
      kind: "hermes-bytecode",
      map: { version: 3, sources: ["src/a.ts"], mappings: "AAAA" },
    };
    expect(sourceMapUpload.parse(upload).map.names).toEqual([]);
    expect(sourceMapUpload.safeParse({ ...upload, bundleSha256: "nope" }).success).toBe(false);
  });
});
