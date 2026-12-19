import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isPrivateDevelopmentPath } from './private-development-path.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' });
const privatePaths = [...new Set(tracked.split('\0').filter(isPrivateDevelopmentPath))];

if (privatePaths.length > 0) {
  console.error(`${privatePaths.length} private development path(s) are tracked. Inspect \`git ls-files\` locally and remove them from the index without deleting your working copies.`);
  process.exitCode = 1;
} else {
  console.log('No private development guidance is tracked.');
}
