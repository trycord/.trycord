import { readFileSync } from 'node:fs';

const metadata = JSON.parse(readFileSync(new URL('../backend/package.json', import.meta.url), 'utf8')) as {
  version?: unknown;
};
if (typeof metadata.version !== 'string' || !/^\d+\.\d+\.\d+(?:-[\da-z.-]+)?$/i.test(metadata.version)) {
  throw new Error('Trycord release version is missing or invalid.');
}

export const releaseDefines = { __TRYCORD_WEB_VERSION__: JSON.stringify(metadata.version) };
