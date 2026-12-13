#!/usr/bin/env node
// Source-only preview, never a deployment. Prohibits API and app serving and
// substitutes a loopback configuration so opening a page cannot call production.
import { createReadStream, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const publicDir = fileURLToPath(new URL('../', import.meta.url));
const assets = fileURLToPath(new URL('../../frontend/assets/', import.meta.url));
const configuredPort = process.env.TRYCORD_STATIC_PREVIEW_PORT || '4173';
if (!/^\d+$/.test(configuredPort) || Number(configuredPort) < 1 || Number(configuredPort) > 65535) {
  throw new Error('TRYCORD_STATIC_PREVIEW_PORT must be a port number from 1 to 65535.');
}
const port = Number(configuredPort);
const origin = 'http://127.0.0.1:' + port;
const mime = new Map([
  ['.html', 'text/html; charset=utf-8'], ['.css', 'text/css; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'], ['.json', 'application/json; charset=utf-8'],
  ['.svg', 'image/svg+xml'], ['.png', 'image/png'], ['.webp', 'image/webp'],
  ['.mp4', 'video/mp4'], ['.ico', 'image/x-icon'], ['.woff', 'font/woff'], ['.woff2', 'font/woff2'],
]);
const aliases = new Map([['/', 'home.html'], ['/docs', 'documentation.html'], ['/welcome', 'home.html']]);
const previewCsp = "default-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-src 'none'; script-src 'self'";

function plain(res, code, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type });
  res.end(body);
}
function rangeOf(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header || '');
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return Number.isSafeInteger(start) && Number.isSafeInteger(end) && start >= 0 && start <= end && end < size ? { start, end } : null;
}
function serveFile(req, res, file, status = 200) {
  const stat = statSync(file);
  if (!stat.isFile()) throw new Error('not a file');
  const contentType = mime.get(path.extname(file));
  if (!contentType) throw new Error('not public');
  const opts = { 'Content-Type': contentType, 'Content-Length': stat.size, 'Cache-Control': 'no-store' };
  let range;
  if (path.extname(file) === '.mp4') {
    opts['Accept-Ranges'] = 'bytes';
    if (req.headers.range) {
      range = rangeOf(req.headers.range, stat.size);
      if (!range) {
        res.writeHead(416, { 'Content-Range': 'bytes */' + stat.size });
        return res.end();
      }
      opts['Content-Range'] = 'bytes ' + range.start + '-' + range.end + '/' + stat.size;
      opts['Content-Length'] = range.end - range.start + 1;
    }
  }
  res.writeHead(range ? 206 : status, opts);
  if (req.method === 'HEAD') return res.end();
  const stream = createReadStream(file, range);
  stream.on('error', () => res.destroy());
  stream.pipe(res);
}
function resolveFile(root, slug) {
  const full = path.resolve(root, slug);
  if (!full.startsWith(path.resolve(root) + path.sep)) throw new Error('not public');
  return full;
}

const server = createServer(async (req, res) => {
  res.setHeader('Content-Security-Policy', previewCsp);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'HEAD' && req.method !== 'GET') return plain(res, 405, 'Read-only static preview.');
  try {
    let pathname = decodeURIComponent(new URL(req.url, origin).pathname).replace(/\/+$/, '') || '/';
    if (pathname === '/backend.json') return plain(res, 200, JSON.stringify({ backendUrl: origin, appUrl: '/app' }), 'application/json');
    if (pathname === '/contact') { res.writeHead(302, { Location: '/support' }); return res.end(); }
    if (pathname.startsWith('/api/') || pathname === '/api') {
      return plain(res, 503, JSON.stringify({ error: { code: 'PREVIEW_ONLY', message: 'No backend in this static preview.' } }), 'application/json');
    }
    if (pathname === '/app' || pathname.startsWith('/app/')) return plain(res, 503, 'This local preview only serves the public site. The Trycord application is not running here.');
    if (pathname === '/favicon.ico') pathname = '/assets/trycord-assets/app/favicon.svg';
    if (pathname.startsWith('/assets/')) return serveFile(req, res, resolveFile(assets, pathname.slice(8)));
    const publicFile = aliases.get(pathname) || (/^\/[a-z0-9-]+$/.test(pathname) ? pathname.slice(1) + '.html' : pathname.slice(1));
    if (!/^(?:[a-z0-9-]+\.html|(?:css|js|media)\/[^\\]+)$/.test(publicFile)) throw new Error('not public');
    return serveFile(req, res, resolveFile(publicDir, publicFile));
  } catch {
    const html = await readFile(path.resolve(publicDir, '404.html'), 'utf8');
    return plain(res, 404, req.method === 'HEAD' ? '' : html, 'text/html; charset=utf-8');
  }
});
server.listen(port, '127.0.0.1', () => console.log('Trycord static preview at ' + origin + '/ (loopback only)'));
