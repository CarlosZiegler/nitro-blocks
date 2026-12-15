import { readFile } from "node:fs/promises";
import { ShipError } from "./errors.ts";

export interface TextEdit {
  start: number;
  end: number;
  value: string;
}

export interface ProjectEdit {
  path: string;
  source: string;
  updated: string;
}

export async function readProjectText(path: string): Promise<string> {
  try {
    return await readFile(path, "utf8");
  } catch {
    throw new ShipError(
      "PROJECT",
      `Cannot read ${path}. Check the native project path and its permissions.`,
    );
  }
}

// Ignore braces inside comments and quoted values in Gradle and OpenStep project files.
const tokens = /"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\/\*[\s\S]*?\*\/|\/\/[^\r\n]*|[{}]/g;

export function closingBrace(source: string, start: number, path: string): number {
  const pattern = new RegExp(tokens);
  pattern.lastIndex = start;
  let depth = 0;
  let token: RegExpExecArray | null;
  while ((token = pattern.exec(source))) {
    if (token[0] === "{") depth++;
    if (token[0] === "}" && --depth === 0) return token.index;
  }
  throw new ShipError(
    "PROJECT",
    `Cannot find a closing brace in ${path}. Check the native project syntax.`,
  );
}

export function withoutComments(source: string): string {
  return source.replace(tokens, (token) =>
    token.startsWith("/") ? token.replace(/[^\r\n]/g, " ") : token,
  );
}

export function applyEdits(source: string, edits: TextEdit[]): string {
  return edits
    .sort((left, right) => right.start - left.start)
    .reduce((text, edit) => text.slice(0, edit.start) + edit.value + text.slice(edit.end), source);
}

export function escapePattern(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
