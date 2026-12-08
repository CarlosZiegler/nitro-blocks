import { readFileSync, writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function normalize(value) {
  if (Array.isArray(value)) return value.map(normalize);
  if (!isObject(value)) return value;
  return Object.fromEntries(
    Object.keys(value).sort().map((key) => [key, normalize(value[key])]),
  );
}

function valueAt(catalog, key) {
  return Object.hasOwn(catalog, key) ? catalog[key] : undefined;
}

function mergeValue(base, current, incoming, path, conflicts) {
  if (isDeepStrictEqual(current, incoming)) return current;
  if (isDeepStrictEqual(current, base)) return incoming;
  if (isDeepStrictEqual(incoming, base)) return current;

  if (isObject(current) && isObject(incoming) && (base === undefined || isObject(base))) {
    return mergeObjects(base ?? {}, current, incoming, path, conflicts);
  }

  conflicts.push(path.map((part) => JSON.stringify(part)).join(' → '));
  return current;
}

function mergeObjects(base, current, incoming, path, conflicts) {
  const keys = [...new Set([...Object.keys(current), ...Object.keys(incoming)])].sort();
  const entries = [];

  for (const key of keys) {
    const value = mergeValue(
      valueAt(base, key),
      valueAt(current, key),
      valueAt(incoming, key),
      [...path, key],
      conflicts,
    );
    if (value !== undefined) entries.push([key, value]);
  }

  return Object.fromEntries(entries);
}

function readCatalog(file, side) {
  try {
    const contents = readFileSync(file, 'utf8');
    // Git supplies an empty ancestor for a file added on both sides.
    const catalog = side === 'base' && contents === '' ? {} : JSON.parse(contents);
    if (!isObject(catalog)) throw new Error('expected a JSON object at the root');
    return catalog;
  } catch (error) {
    throw new Error(`${side} catalog: ${error.message}`);
  }
}

const [baseFile, currentFile, incomingFile, catalogPath] = process.argv.slice(2);
try {
  const base = readCatalog(baseFile, 'base');
  const current = readCatalog(currentFile, 'current');
  const incoming = readCatalog(incomingFile, 'incoming');
  const conflicts = [];
  const merged = mergeObjects(base, current, incoming, [], conflicts);
  if (conflicts.length) {
    throw new Error(`different values for ${conflicts.join(', ')}`);
  }
  writeFileSync(currentFile, `${JSON.stringify(normalize(merged), null, 2)}\n`);
} catch (error) {
  console.error(`i18n merge failed for ${catalogPath}: ${error.message}`);
  process.exitCode = 1;
}
