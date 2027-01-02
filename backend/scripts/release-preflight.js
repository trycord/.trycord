#!/usr/bin/env node
'use strict';

const { execFileSync } = require('node:child_process');
const { parseArgs } = require('node:util');

const OID = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;

function gitReader(repo) {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_NO_LAZY_FETCH: '1' };
  for (const name of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR',
    'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES']) delete env[name];
  return (...args) => execFileSync('git', [
    '--no-optional-locks', '-c', 'core.fsmonitor=false', '-C', repo, ...args,
  ], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 5000,
    maxBuffer: 8 * 1024 * 1024,
    env,
  });
}

function doctor({ git, candidate, nodeVersion = process.versions.node }) {
  if (candidate !== undefined && !OID.test(candidate)) {
    throw new Error('Provide --candidate as a full commit ID already available in the checkout.');
  }
  const head = git('rev-parse', '--verify', 'HEAD^{commit}').trim();
  if (!OID.test(head)) throw new Error('Could not resolve the checkout commit.');
  const clean = git('status', '--porcelain=v1', '-z', '--untracked-files=normal').length === 0;
  const checks = {
    nodeVersion,
    nodeAtLeast22: Number(nodeVersion.split('.')[0]) >= 22,
    cleanWorktree: clean,
  };
  if (!candidate) return { head, candidate: null, checks, decision: 'candidate-required', canApply: false };
  if (git('cat-file', '-t', candidate).trim() !== 'commit') {
    throw new Error('The local candidate object is not a commit.');
  }
  try {
    git('merge-base', '--is-ancestor', head, candidate);
  } catch (error) {
    if (error.status !== 1) throw error;
    return { head, candidate, checks, decision: 'not-fast-forward', canApply: false };
  }
  const files = git(
    'diff', '--name-only', '--no-renames', '--no-ext-diff', '--no-textconv', '-z', head, candidate, '--',
  ).split('\0').filter(Boolean);
  const review = {
    // Includes deletes and renames out of currently known DB/migration paths.
    databaseChanges: files.some(name => /^(?:backend\/src\/db(?:\/|\.js$)|backend\/scripts\/(?:migrat|storage-migrat))/.test(name)),
    runtimeChanges: files.some(name => /^(?:(?:backend|frontend)\/package(?:-lock)?\.json|Dockerfile|ecosystem\.config\.js|docker-compose\.yml)$/.test(name)),
  };
  return {
    head, candidate, checks, review, changedFileCount: files.length,
    decision: !clean || !checks.nodeAtLeast22 ? 'blocked' : candidate === head ? 'already-current' : 'manual-review',
    canApply: false,
  };
}

function main(args) {
  const { values } = parseArgs({
    args,
    options: { repo: { type: 'string', default: process.cwd() }, candidate: { type: 'string' } },
  });
  const result = doctor({ git: gitReader(values.repo), candidate: values.candidate });
  console.log(JSON.stringify(result, null, 2));
  if (['not-fast-forward', 'blocked'].includes(result.decision)) process.exitCode = 2;
}

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    // Child stderr can include repository paths; report only a bounded diagnosis.
    console.error(error.status !== undefined || error.code
      ? 'Unable to inspect this local checkout or candidate. No update was applied.'
      : error.message);
    process.exitCode = 2;
  }
}
module.exports = { doctor, gitReader };
