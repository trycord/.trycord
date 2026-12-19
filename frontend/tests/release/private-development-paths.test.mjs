import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { isPrivateDevelopmentPath } from '../../scripts/private-development-path.mjs';

const sourceRoot = fileURLToPath(new URL('../../..', import.meta.url));

test('private path check recognizes exact names on POSIX and Windows', () => {
  for (const path of ['AGENTS.md', 'a/AGENTS.local.md', 'a/CLAUDE.md', 'a/.cursor/rules',
    'a\\.claude\\rules', 'a/.codex/settings']) {
    assert.equal(isPrivateDevelopmentPath(path), true, path);
  }
  for (const path of ['CONTRIBUTING.md', 'LICENSE', 'a/AGENTS.md.example', 'a/codex-logo.svg']) {
    assert.equal(isPrivateDevelopmentPath(path), false, path);
  }
});

test('both release stagers preserve public assets without copying local guidance', t => {
  const root = mkdtempSync(join(tmpdir(), 'trycord-release-test-'));
  t.after(() => rmSync(root, { force: true, recursive: true }));

  for (const path of ['frontend/scripts/private-development-path.mjs',
    'frontend/scripts/stage-web.mjs', 'trycord-desktop/scripts/stage-client.mjs']) {
    const target = join(root, path);
    mkdirSync(dirname(target), { recursive: true });
    cpSync(join(sourceRoot, path), target);
  }

  for (const path of ['frontend/backend.json', 'frontend/app.webmanifest', 'frontend/index.html',
    'frontend/dist/client.html', 'trycord-desktop/package.json']) {
    const target = join(root, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, path.endsWith('.html') ? '<head><base href="/"></head>' : '{}');
  }

  for (const dir of ['assets', 'css', 'js', 'mobile', 'packages', 'portal']) {
    mkdirSync(join(root, 'frontend', dir));
  }

  const paths = ['AGENTS.md', 'AGENTS.local.md', 'CLAUDE.md', '.cursor/rules',
    '.claude/rules', '.codex/settings', 'LICENSE.md', 'mesh.glb'];
  const source = join(root, 'frontend', 'assets');
  for (const path of paths) {
    const fullPath = join(source, path);
    mkdirSync(dirname(fullPath), { recursive: true });
    writeFileSync(fullPath, 'release fixture');
  }
  const filesIn = dir => readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => relative(dir, join(entry.parentPath, entry.name)))
    .sort();

  execFileSync(process.execPath, [join(root, 'frontend/scripts/stage-web.mjs')], { env: {} });
  execFileSync(process.execPath, [join(root, 'trycord-desktop/scripts/stage-client.mjs')], { env: {} });
  assert.deepEqual(filesIn(join(root, 'frontend/dist/assets')), ['LICENSE.md', 'mesh.glb']);
  assert.deepEqual(filesIn(join(root, 'trycord-desktop/client/assets')), ['LICENSE.md', 'mesh.glb']);
  assert.equal(filesIn(source).length, paths.length, 'working copy is not modified');
});
