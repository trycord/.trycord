/* Static inventory of API router mounts. It does not import server.js or
   the routers, so it never starts the backend or touches a live database. */
import { readFile, readdir } from 'node:fs/promises';

const backend = new URL('../../backend/src/', import.meta.url);
const source = await readFile(new URL('server.js', backend), 'utf8');
const mounts = [];
for (const match of source.matchAll(/app\.use\(['"]([^'"]+)['"],\s*require\(['"]\.\/routes\/([^'"]+)['"]\)\)/g)) {
  mounts.push({ prefix: match[1], module: match[2] });
}
if (/app\.use\(require\(['"]\.\/routes\/continuum['"]\)\)/.test(source)) {
  mounts.push({ prefix: '(paths declared inside router)', module: 'continuum' });
}
for (const match of source.matchAll(/app\.use\(['"]([^'"]+)['"],\s*inviteRoutes\.(managed|byCode)\)/g)) {
  mounts.push({ prefix: match[1], module: 'invites (' + match[2] + ')' });
}
if (!mounts.length) throw new Error('No mounts found; check how the server registers routes.');
const rows = [];
for (const mount of mounts.sort((a, b) => a.module.localeCompare(b.module))) {
  const name = mount.module.split(' ')[0];
  let router;
  try { router = await readFile(new URL('routes/' + name + '.js', backend), 'utf8'); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const directory = new URL('routes/' + name + '/', backend);
    const files = (await readdir(directory, { recursive: true })).filter(file => file.endsWith('.js'));
    router = (await Promise.all(files.map(file => readFile(new URL(file, directory), 'utf8')))).join('\n');
  }
  const declarations = [...router.matchAll(/\b(\w+)\.(get|post|put|patch|delete)\(\s*['"]([^'"]+)['"]/g)]
    .filter(match => /^(router|managed|byCode)$/.test(match[1]))
    .filter(match => !mount.module.includes('(') || mount.module.endsWith('(' + match[1] + ')'))
    .map(match => match[2].toUpperCase() + ' ' + match[3]);
  rows.push({ ...mount, declarations, generatedRoutes: mount.module === 'developer' });
}
if (process.argv.includes('--json')) console.log(JSON.stringify(rows, null, 2));
else for (const { module, prefix, declarations } of rows) {
  console.log(module + ' · ' + prefix);
  for (const declaration of declarations) console.log('  ' + declaration);
  if (module === 'developer') console.log('  (additional routes compiled from developer definitions)');
}
