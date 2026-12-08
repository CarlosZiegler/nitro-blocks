import { processColor, type ColorValue } from "nitro-ui-renderer";
import { defaultTokens, lightColors, type ResolvedThemeTokens } from "./tokens";
import type { ThemeOptions } from "./create-theme";

const weights = ["regular", "medium", "semibold", "bold"];
const easings = ["easeIn", "easeOut", "easeInOut", "linear"];

function invalid(path: string, expected: string): never {
  throw new TypeError(`NitroUI theme: ${path} must be ${expected}.`);
}

function record(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    invalid(path, "an object");
  }
  return value as Record<string, unknown>;
}

function color(value: unknown, path: string, allowNumber = false) {
  if (typeof value !== "string" && !(allowNumber && typeof value === "number")) {
    invalid(path, "a native color");
  }
  try {
    processColor(value as ColorValue);
  } catch {
    invalid(path, "a native color");
  }
}

function number(value: unknown, path: string, min: number, max = Infinity) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    invalid(path, max === Infinity ? `a finite number ≥ ${min}` : `a number between ${min} and ${max}`);
  }
}

function keys(value: unknown, reference: object, path: string, visit: (value: unknown, path: string, key: string) => void) {
  for (const [key, entry] of Object.entries(record(value, path))) {
    if (!Object.hasOwn(reference, key)) invalid(`${path}.${key}`, "a known token");
    if (entry !== undefined) visit(entry, `${path}.${key}`, key);
  }
}

function face(value: unknown, path: string) {
  if (value !== null && (typeof value !== "string" || value.trim() === "")) {
    invalid(path, "an imported font asset or null");
  }
}

function textKey(value: unknown, path: string, key: string) {
  if (key === "fontWeight" && !weights.includes(String(value))) invalid(path, "a supported font weight");
  if (key === "fontSize" || key === "lineHeight") number(value, path, Number.EPSILON);
  if (key === "font") face(value, path);
  if (key === "variant" && (typeof value !== "string" || !Object.hasOwn(defaultTokens.light.text, value))) {
    invalid(path, "a typography role");
  }
}

function validateParts(value: unknown, path: string) {
  for (const [part, style] of Object.entries(record(value, path))) {
    if (style === undefined) continue;
    keys(style, { layout: true, style: true, text: true }, `${path}.${part}`, (section, sectionPath, key) => {
      for (const [prop, entry] of Object.entries(record(section, sectionPath))) {
        if (entry === undefined) continue;
        const propPath = `${sectionPath}.${prop}`;
        if (key === "text") textKey(entry, propPath, prop);
        if (prop === "color" || prop === "borderColor") color(entry, propPath, true);
        if (prop === "background") {
          if (typeof entry === "object" && entry !== null && "type" in entry && entry.type === "linear-gradient") {
            const colors = "colors" in entry ? entry.colors : undefined;
            if (!Array.isArray(colors) || colors.length < 2) invalid(`${propPath}.colors`, "at least two colors");
            colors.forEach((value, index) => color(value, `${propPath}.colors[${index}]`, true));
          } else {
            color(entry, propPath, true);
          }
        }
        if (key === "style" && prop === "boxShadow") validateShadow(entry, propPath, true);
        if (typeof entry === "number") number(entry, propPath, prop === "cornerRadius" ? 0 : -Infinity);
      }
    });
  }
}

function validateComponents(value: unknown, path: string) {
  // Family names may be added by TypeScript module augmentation.
  for (const [family, recipe] of Object.entries(record(value, path))) {
    if (recipe === undefined) continue;
    const familyPath = `${path}.${family}`;
    keys(recipe, { parts: true, sizes: true, variants: true }, familyPath, (section, sectionPath, key) => {
      if (key === "parts") {
        validateParts(section, sectionPath);
      } else {
        for (const [name, parts] of Object.entries(record(section, sectionPath))) {
          if (parts !== undefined) validateParts(parts, `${sectionPath}.${name}`);
        }
      }
    });
  }
}

function validateChart(value: unknown, path: string, key: string) {
  if (key === "series") {
    if (!Array.isArray(value) || value.length !== 6) invalid(path, "an array of six colors");
    value.forEach((value, index) => color(value, `${path}[${index}]`));
  } else {
    color(value, path);
  }
}

function validateShadow(value: unknown, path: string, allowNumber = false) {
  if (!Array.isArray(value)) invalid(path, "an array of shadow layers");
  value.forEach((layer, index) => {
    const layerPath = `${path}[${index}]`;
    const fields = record(layer, layerPath);
    for (const key of ["offsetX", "offsetY", "blurRadius"]) {
      if (allowNumber && key === "blurRadius" && fields[key] === undefined) continue;
      number(fields[key], `${layerPath}.${key}`, key === "blurRadius" ? 0 : -Infinity);
    }
    color(fields.color, `${layerPath}.color`, allowNumber);
  });
}

function validateGroups(value: unknown, path: string, palette: boolean) {
  const { typography, colors, ...defaults } = defaultTokens.light;
  const shape = { ...defaults, fontFamilies: true, materials: true, density: true, components: true };
  const metrics = {
    ...shape, ...(palette ? { colors: lightColors } : {}),
  };
  keys(value, metrics, path, (entry, field, group) => {
    switch (group) {
      case "density":
        if (entry !== "compact" && entry !== "comfortable" && entry !== "spacious") {
          invalid(field, "compact, comfortable or spacious");
        }
        break;
      case "materials":
        keys(entry, { glass: true }, field, (glass, location) => {
          if (typeof glass !== "boolean") invalid(location, "a boolean");
        });
        break;
      case "fontFamilies":
        keys(entry, { body: true, heading: true }, field, (family, location) => {
          keys(family, { regular: true, medium: true, semibold: true, bold: true }, location, face);
        });
        break;
      case "text":
        keys(entry, defaults.text, field, (role, location) => {
          keys(role, { font: true, fontSize: true, fontWeight: true, lineHeight: true }, location, textKey);
        });
        break;
      case "motion":
        keys(entry, defaults.motion, field, (motion, location, key) => {
          if (key === "duration") keys(motion, defaults.motion.duration, location, (value, path) => number(value, path, 0));
          else if (key === "spring") keys(motion, defaults.motion.spring, location, (spring, path) => {
            keys(spring, defaults.motion.spring.snappy, path, (value, path) => number(value, path, 0));
          });
          else if (key === "easing") keys(motion, defaults.motion.easing, location, (easing, path) => {
            if (!easings.includes(String(easing))) invalid(path, "a supported easing curve");
          });
          else number(motion, location, 0, key === "enterOffset" ? Infinity : 1);
        });
        break;
      case "chart": keys(entry, defaults.chart, field, validateChart); break;
      case "shadow": keys(entry, defaults.shadow, field, (value, path) => validateShadow(value, path)); break;
      case "components": validateComponents(entry, field); break;
      case "colors": keys(entry, lightColors, field, (colorValue, path) => color(colorValue, path)); break;
      case "opacity": keys(entry, defaults.opacity, field, (value, path) => number(value, path, 0, 1)); break;
      case "control": keys(entry, defaults.control, field, (value, path) => number(value, path, Number.EPSILON)); break;
      case "radius": keys(entry, defaults.radius, field, (value, path) => number(value, path, 0)); break;
      case "spacing": keys(entry, defaults.spacing, field, (value, path) => number(value, path, 0)); break;
    }
  });
}

export function validateOverrides(options: ThemeOptions) {
  const { base, light, dark, schemes, ...shared } = options;
  validateGroups(shared, "options", false);
  if (base !== undefined) {
    const appearances = record(base, "base");
    for (const scheme of ["light", "dark"]) record(appearances[scheme], `base.${scheme}`);
  }
  if (light !== undefined) keys(light, lightColors, "light", (value, path) => color(value, path));
  if (dark !== undefined) keys(dark, lightColors, "dark", (value, path) => color(value, path));
  if (schemes !== undefined) keys(schemes, { light: true, dark: true }, "schemes", (value, path) => {
    validateGroups(value, path, true);
  });
}

export function validateTheme(tokens: ResolvedThemeTokens, path: string) {
  for (const [role, text] of Object.entries(tokens.text)) {
    if (text.lineHeight < text.fontSize) {
      invalid(`${path}.text.${role}.lineHeight`, "at least as large as fontSize");
    }
  }
}
