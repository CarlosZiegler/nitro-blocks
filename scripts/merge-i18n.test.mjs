import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { devNull, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const driver = fileURLToPath(new URL('./merge-i18n.mjs', import.meta.url));

function runDriver(base, current, incoming) {
  const directory = mkdtempSync(join(tmpdir(), 'nitroui-i18n-'));
  try {
    const baseFile = join(directory, 'base');
    const currentFile = join(directory, 'current');
    const incomingFile = join(directory, 'incoming');
    writeFileSync(baseFile, base);
    writeFileSync(currentFile, current);
    writeFileSync(incomingFile, incoming);
    const { status, stderr } = spawnSync(
      process.execPath,
      [driver, baseFile, currentFile, incomingFile, 'translations/fr.json'],
      { encoding: 'utf8' },
    );
    return { status, stderr, output: readFileSync(currentFile, 'utf8') };
  } finally {
    rmSync(directory, { recursive: true });
  }
}

test('unions flat catalogs, deduplicates matching values, and sorts keys', () => {
  const current = '{"z":"both","m":"current","__proto__":"translation"}';
  const incoming = '{"z":"both","a":"incoming"}';
  const forward = runDriver('', current, incoming);
  const reverse = runDriver('', incoming, current);
  assert.equal(forward.status, 0, forward.stderr);
  assert.equal(reverse.status, 0, reverse.stderr);
  assert.equal(forward.output, reverse.output);
  assert.equal(forward.output, '{\n  "__proto__": "translation",\n  "a": "incoming",\n  "m": "current",\n  "z": "both"\n}\n');
});

test('unions landing sections and preserves matching arrays', () => {
  const current = '{"hero":{"start":"Start"},"items":[{"z":true,"a":null}]}';
  const incoming = '{"hero":{"browse":"Browse"},"items":[{"a":null,"z":true}]}';
  const result = runDriver('{}', current, incoming);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.output), {
    hero: { browse: 'Browse', start: 'Start' },
    items: [{ a: null, z: true }],
  });
  assert.equal(result.output, runDriver('{}', incoming, current).output);
});

test('preserves one-sided deletions and edits alongside new keys', () => {
  const base = '{"obsolete":null,"hero":{"old":"Old","title":"Title"}}';
  const current = '{"hero":{"title":"Title"}}';
  const incoming = '{"new":"New","obsolete":null,"hero":{"old":"Old","title":"Heading"}}';
  const forward = runDriver(base, current, incoming);
  const reverse = runDriver(base, incoming, current);
  assert.equal(forward.status, 0, forward.stderr);
  assert.equal(reverse.status, 0, reverse.stderr);
  assert.deepEqual(JSON.parse(forward.output), { hero: { title: 'Heading' }, new: 'New' });
  assert.equal(forward.output, reverse.output);
});

test('reports concurrent edits and leaves the current catalog intact', () => {
  const base = '{"items":["a"],"hero":{"start":"Go"},"title":"Name"}';
  const current = '{"items":["a","b"],"hero":{"start":"Start"},"title":"Title"}';
  const incoming = '{"items":["b","a"],"hero":{"start":"Begin"},"title":null}';
  const result = runDriver(base, current, incoming);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /translations\/fr\.json.*"hero" → "start".*"items".*"title"/);
  assert.equal(result.output, current);
});

test('reports deletion versus modification in either direction', () => {
  const base = '{"hero":{"title":"Title"},"obsolete":null}';
  const deleted = '{"hero":{}}';
  const modified = '{"hero":{"title":"Heading"},"obsolete":"Revised"}';

  for (const [current, incoming] of [[deleted, modified], [modified, deleted]]) {
    const result = runDriver(base, current, incoming);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /"hero" → "title".*"obsolete"/);
    assert.equal(result.output, current);
  }
});

test('rejects invalid JSON and non-object catalogs without writing', () => {
  for (const incoming of ['{', '[]']) {
    const result = runDriver('{}', '{}', incoming);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /incoming catalog/);
    assert.equal(result.output, '{}');
  }
  const result = runDriver('[]', '{}', '{}');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /base catalog/);
  assert.equal(result.output, '{}');
});

test('Git merges from a branch that predates the driver and its attributes', () => {
  const directory = mkdtempSync(join(tmpdir(), "nitroui i18n's "));
  const current = join(directory, 'current');
  const incoming = join(directory, 'incoming');
  const catalog = 'apps/site/content/translations/fr.json';
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
  env.GIT_CONFIG_GLOBAL = devNull;
  env.GIT_CONFIG_NOSYSTEM = '1';

  function run(cwd, command, ...args) {
    const result = spawnSync(command, args, { cwd, env, encoding: 'utf8' });
    assert.equal(result.status, 0, result.error?.message ?? result.stderr + result.stdout);
  }

  try {
    mkdirSync(join(current, dirname(catalog)), { recursive: true });
    run(current, 'git', 'init', '-q', '--initial-branch=before-driver');
    run(current, 'git', 'config', 'user.name', 'Merge Driver Test');
    run(current, 'git', 'config', 'user.email', 'merge-driver@example.invalid');
    writeFileSync(join(current, catalog), '{"old":"Old"}\n');
    run(current, 'git', 'add', catalog);
    run(current, 'git', 'commit', '-qm', 'Add catalog');
    run(current, 'git', 'worktree', 'add', '-qb', 'with-driver', incoming);

    mkdirSync(join(incoming, 'scripts'));
    for (const path of ['.gitattributes', 'scripts/setup-git.sh', 'scripts/merge-i18n.mjs']) {
      copyFileSync(new URL(`../${path}`, import.meta.url), join(incoming, path));
    }
    writeFileSync(join(incoming, catalog), '{"old":"Old","incoming":"Incoming"}\n');
    run(incoming, 'git', 'add', '.');
    run(incoming, 'git', 'commit', '-qm', 'Install driver and add translation');

    const attributes = join(current, '.git/info/attributes');
    writeFileSync(attributes, 'README.md text');
    run(incoming, 'sh', 'scripts/setup-git.sh');
    run(incoming, 'sh', 'scripts/setup-git.sh');
    assert.equal(
      readFileSync(attributes, 'utf8'),
      'README.md text\n' +
        'apps/site/content/translations/*.json merge=i18n-union\n' +
        'apps/site/src/i18n/*.json merge=i18n-union\n',
    );

    writeFileSync(join(current, catalog), '{"current":"Current"}\n');
    run(current, 'git', 'add', catalog);
    run(current, 'git', 'commit', '-qm', 'Replace old translation');
    assert.equal(existsSync(join(current, 'scripts/merge-i18n.mjs')), false);
    assert.equal(existsSync(join(current, '.gitattributes')), false);
    run(current, 'git', 'merge', '--no-edit', 'with-driver');
    assert.deepEqual(JSON.parse(readFileSync(join(current, catalog), 'utf8')), {
      current: 'Current',
      incoming: 'Incoming',
    });
  } finally {
    rmSync(directory, { recursive: true });
  }
});
