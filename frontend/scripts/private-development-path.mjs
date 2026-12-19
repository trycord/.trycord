// These are local workflow files, not user-facing documentation or attribution.
const privateNames = new Set([
  'AGENTS.md',
  'AGENTS.local.md',
  'CLAUDE.md',
  '.cursor',
  '.claude',
  '.codex',
]);

export function isPrivateDevelopmentPath(path) {
  return path.split(/[\\/]/).some(name => privateNames.has(name));
}
