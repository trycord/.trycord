const test = require('node:test');
const assert = require('node:assert/strict');
const { errorDocument, sendErrorDocument, wantsErrorDocument } = require('../../src/http-error-page');

const request = ({ path = '/docs', method = 'GET', dest, accept = 'text/html,application/xhtml+xml', accepts = 'html' } = {}) => ({
  path, method, get: (name) => name === 'Accept' ? accept : dest, accepts: () => accepts,
});

test('public failures use distinct, safe documents and only maintenance is presented as temporary unavailability', () => {
  const titles = { 400: 'This request', 401: 'Sign in', 403: 'You don’t have access', 404: 'This page isn’t here',
    429: 'Too many requests', 500: 'Something went wrong', 502: 'couldn’t reach', 503: 'We’ll be right back', 504: 'took too long' };
  for (const [status, title] of Object.entries(titles)) {
    const html = errorDocument(+status);
    assert.ok(html.includes('Error ' + status));
    assert.ok(html.includes(title));
    assert.equal(html.includes('We’ll be right back'), status === '503');
    assert.match(html, /name="robots" content="noindex"/);
    assert.ok(!html.includes('<script'));
  }
  assert.ok(!errorDocument('<script>').includes('<script>'));
});

test('only explicit browser document navigation receives browser HTML', () => {
  assert.ok(wantsErrorDocument(request()));
  assert.ok(wantsErrorDocument(request({ method: 'HEAD', dest: 'document' })));
  for (const options of [{ method: 'POST' }, { path: '/api/v1' }, { path: '/uploads/file' }, { path: '/css/site.css' },
    { dest: 'script' }, { accept: '*/*' }, { accept: 'application/json' }, { accept: 'text/html;q=0', accepts: false }]) {
    assert.equal(wantsErrorDocument(request(options)), false, JSON.stringify(options));
  }
  const sent = {};
  const res = { status(n) { sent.status = n; return this; }, set(value) { sent.headers = value; return this; },
    type(value) { sent.type = value; return this; }, send(value) { sent.html = value; return this; } };
  assert.ok(sendErrorDocument(request(), res, 503));
  assert.equal(sent.status, 503);
  assert.equal(sent.headers['Cache-Control'], 'no-store');
  assert.match(sent.html, /We’ll be right back/);
  assert.equal(sendErrorDocument(request({ path: '/api/health' }), res, 503), false);
});
