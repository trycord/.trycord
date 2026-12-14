import { readFileSync } from 'node:fs';

const versionPattern = /^\d+\.\d+\.\d+(?:-[\da-z.-]+)?$/;
const releaseInput = JSON.parse(readFileSync(new URL('./release-names.json', import.meta.url), 'utf8')) as unknown;
const metadata = JSON.parse(readFileSync(new URL('../backend/package.json', import.meta.url), 'utf8')) as {
  version?: unknown;
};

export function releaseNameFor(version: unknown, entries: unknown): string {
  if (typeof version !== 'string' || !versionPattern.test(version)) {
    throw new Error('Trycord release version is missing or invalid.');
  }
  if (!Array.isArray(entries)) throw new Error('Trycord release names must be an array.');
  const releases = new Map<string, string>();
  const names = new Set<string>();
  for (const entry of entries) {
    if (!entry || typeof entry.version !== 'string' || !versionPattern.test(entry.version)
      || typeof entry.name !== 'string' || !entry.name.trim() || entry.name.trim() !== entry.name) {
      throw new Error('A Trycord release name entry is invalid.');
    }
    const normalized = entry.name.normalize('NFKC').replace(/\s+/gu, ' ').toLowerCase();
    if (releases.has(entry.version)) throw new Error('Duplicate Trycord release version: ' + entry.version);
    if (names.has(normalized)) throw new Error('Duplicate Trycord release name: ' + entry.name);
    releases.set(entry.version, entry.name);
    names.add(normalized);
  }
  const name = releases.get(version);
  if (!name) throw new Error('Assign a unique name in frontend/release-names.json for Trycord ' + version + '.');
  return name;
}

export const releaseDefines = {
  __TRYCORD_WEB_VERSION__: JSON.stringify(metadata.version),
  __TRYCORD_WEB_RELEASE_NAME__: JSON.stringify(releaseNameFor(metadata.version, releaseInput)),
};
