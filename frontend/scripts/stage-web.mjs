// Finalize the front-end package without changing the source legacy entry.
// The resulting tree works with TRYCORD_CLIENT_DIR, Docker's existing mount,
// or a static web server configured with an HTML-history fallback.
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const pkg = fileURLToPath(new URL('..', import.meta.url));
const out = join(pkg, 'dist');
const builtEntry = join(out, 'client.html');
if (!existsSync(builtEntry)) throw new Error('Run Vite build before staging the web client.');

// The hashed Vite assets share the existing assets directory without replacing
// the canonical image and token trees. The standalone mobile client still
// imports packages and shared modules by URL.
for (const name of ['assets', 'css', 'js', 'mobile', 'packages', 'backend.json', 'app.webmanifest']) {
  cpSync(join(pkg, name), join(out, name), { recursive: true, force: false });
}
renameSync(builtEntry, join(out, 'index.html'));

// A generated package may target a CDN under /app or an API origin distinct
// from the static host. Express rewrites both values from its deployment config.
const mount = String(process.env.TRYCORD_STATIC_MOUNT || '').replace(/\/+$/, '');
if (mount && !/^\/(?:[A-Za-z0-9_-]+\/?)+$/.test(mount)) {
  throw new Error('TRYCORD_STATIC_MOUNT must be an absolute URL path such as /app.');
}
const index = join(out, 'index.html');
const document = readFileSync(index, 'utf8')
  .replace('<base href="/">', '<base href="' + mount + '/">')
  .replace('</head>', [
    '  <meta name="trycord-history" content="legacy-server">',
    '  <link rel="manifest" href="./app.webmanifest">',
    '  <meta name="apple-mobile-web-app-title" content="Trycord">',
    '  <link rel="apple-touch-icon" sizes="180x180" href="./assets/trycord-assets/app/trycord-touch-180.png">',
    '</head>',
  ].join('\n'));
writeFileSync(index, document);

// Static hosts copy these entry documents to site-root /developers, beside
// (not inside) the client asset mount. All share the same hashed app assets.
const portalDocument = document
  .replace('<title>Trycord</title>', '<title>Trycord App Portal</title>')
  .replace('</head>', '  <meta name="robots" content="noindex">\n</head>');
for (const relative of ['developers', 'developers/console', 'developers/console/applications', 'developers/console/keys', 'developers/console/webhooks']) {
  const dir = join(out, relative);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.html'), portalDocument);
}


const named = process.env.TRYCORD_STATIC_API_URL;
if (named) {
  const url = new URL(named);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('TRYCORD_STATIC_API_URL must be an HTTP(S) address without credentials.');
  for (const relative of ['backend.json', 'mobile/backend.json']) {
    writeFileSync(join(out, relative), JSON.stringify({ backendUrl: url.href.replace(/\/+$/, '') }, null, 2) + '\n');
  }
}
