// The community directory, run.
//
// The defect this file exists to catch: the API returns a community's icon
// as a path, and the page used that path as the image's address. A path
// resolves against the page's own origin, so on a deployment where the site
// and the API are different places the icon 404s, and the community is shown
// with a broken image.
//
// The directory is therefore run against a stub API that returns an icon
// path, and the image is looked for in the rendered tree.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const { PUBLIC_DIR } = require('./helpers');

function element(tag) {
  return {
    tagName: String(tag || 'div').toUpperCase(),
    children: [],
    attributes: {},
    handlers: {},
    textContent: '',
    className: '',
    setAttribute(k, v) { this.attributes[k] = v; },
    getAttribute(k) { return this.attributes[k] === undefined ? null : this.attributes[k]; },
    removeAttribute(k) { delete this.attributes[k]; },
    appendChild(c) { this.children.push(c); return c; },
    removeChild(c) { this.children = this.children.filter((x) => x !== c); return c; },
    addEventListener(name, fn) { (this.handlers[name] = this.handlers[name] || []).push(fn); },
    // Dispatching a click is how a test asks the page to do something.
    click() { (this.handlers.click || []).forEach((fn) => fn({ target: this })); },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    closest() { return null; },
    get firstChild() { return this.children[0] || null; },
  };
}

function findAll(node, tagName, out) {
  out = out || [];
  if (!node) return out;
  if (node.tagName === tagName) out.push(node);
  (node.children || []).forEach((c) => findAll(c, tagName, out));
  return out;
}

function runDirectory(options) {
  const calls = [];
  const parts = {};
  const host = element('section');
  ['[data-dir-search]', '[data-dir-sort]', '[data-dir-results]', '[data-dir-pager]', '[data-dir-preview]']
    .forEach((selector) => { parts[selector] = element('div'); });
  host.querySelector = (selector) => parts[selector] || null;

  const context = {
    console,
    Promise,
    URL,
    URLSearchParams,
    AbortController,
    setTimeout,
    clearTimeout,
    document: {
      querySelector(selector) {
        if (selector === '[data-directory]') return host;
        if (selector === 'meta[name="trycord-api"]') {
          return options.apiMeta ? { content: options.apiMeta, getAttribute: () => options.apiMeta } : null;
        }
        return null;
      },
      getElementById() { return null; },
      createElement: element,
      createElementNS: (ns, tag) => element(tag),
      createTextNode: (text) => ({ nodeType: 3, textContent: String(text) }),
      documentElement: element('html'),
      body: element('body'),
    },
    location: { origin: options.origin || 'https://site.example', href: (options.origin || 'https://site.example') + '/' },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    fetch(url, init) {
      calls.push({ url: String(url), method: (init && init.method) || 'GET', cache: init && init.cache });
      return options.fetch(String(url), (init && init.method) || 'GET');
    },
  };
  context.window = context;
  context.globalThis = context;
  vm.createContext(context);

  for (const file of ['js/public-api.js', 'js/communities.js']) {
    const code = fs.readFileSync(path.join(PUBLIC_DIR, file), 'utf8');
    vm.runInContext(code, context, { filename: file });
  }
  return { calls, parts };
}

function json(body) {
  return Promise.resolve({
    ok: true,
    status: 200,
    text: () => Promise.resolve(JSON.stringify(body)),
    json: () => Promise.resolve(body),
  });
}

function settle() {
  return new Promise((resolve) => setTimeout(resolve, 30));
}

const LISTING = {
  items: [{
    id: 'one',
    name: 'A community',
    description: 'A description.',
    icon_url: '/uploads/icon.png',
    member_count: 3,
    channel_count: 1,
  }],
  total: 1,
  pages: 1,
};

test('a community icon is fetched from the API, not from the site', async () => {
  const { parts, calls } = runDirectory({
    origin: 'https://site.example',
    apiMeta: 'https://api.example.test',
    fetch: (url) => {
      if (url.includes('/api/discover/servers')) return json(LISTING);
      return json({});
    },
  });
  await settle();

  const images = findAll(parts['[data-dir-results]'], 'IMG');
  assert.equal(images.length, 1, 'the community icon was not rendered');
  assert.equal(images[0].getAttribute('src'), 'https://api.example.test/uploads/icon.png',
    'the icon was addressed against the site rather than the API');
  assert.ok(calls.every((c) => c.url.startsWith('https://api.example.test')),
    'the directory asked the site for something: ' + JSON.stringify(calls));
});

test('the link into the application is addressed by the instance', async () => {
  const { parts } = runDirectory({
    origin: 'https://site.example',
    apiMeta: 'https://api.example.test',
    fetch: (url) => {
      if (url.includes('/api/discover/servers/one')) {
        return json({ id: 'one', name: 'A community', description: 'A description.', channels: [] });
      }
      if (url.includes('/api/discover/servers?')) return json(LISTING);
      return json({});
    },
  });
  await settle();

  // Selecting a community is what renders the preview and its links.
  const card = findAll(parts['[data-dir-results]'], 'BUTTON')[0];
  assert.ok(card, 'the directory did not render a community');
  card.click();
  await settle();

  const links = findAll(parts['[data-dir-preview]'], 'A');
  assert.ok(links.length, 'the preview has no links');
  for (const link of links) {
    const href = link.getAttribute('href');
    if (href === null) continue;
    assert.ok(String(href).startsWith('https://site.example/app'),
      'a link into the application was addressed by hand: ' + href);
  }
});

test('only Discover results appear; an explicit opt-out is never rendered', async () => {
  const { calls, parts } = runDirectory({
    apiMeta: 'https://api.example.test',
    fetch: url => url.includes('/api/discover/servers?') ? json({
      ...LISTING, items: [
        LISTING.items[0],
        { id: 'public-hidden', name: 'Public but not Discover', is_public: 1, is_discoverable: 0 },
        { id: 'private', name: 'Private', isPublic: false, isDiscoverable: true },
        { id: 'ambiguous', name: 'Unknown', isDiscoverable: null },
        { id: 'also-listed', name: 'Discover on', is_public: 1, is_discoverable: 1 },
      ],
    }) : json({}),
  });
  await settle();
  assert.deepEqual(findAll(parts['[data-dir-results]'], 'H3').map(node => node.textContent), ['A community', 'Discover on']);
  assert.ok(calls.some(({ url, cache }) => url.includes('/api/discover/servers?') && cache === 'no-store'));
  assert.ok(!calls.some(({ url }) => /\/api\/servers(?:[/?]|$)/.test(url)));
});

test('a late preview cannot replace the newer selected community', async () => {
  let completeFirst;
  const { parts, calls } = runDirectory({
    apiMeta: 'https://api.example.test',
    fetch: url => {
      if (url.includes('/api/discover/servers?')) return json({
        ...LISTING, items: [LISTING.items[0], { id: 'two', name: 'Second community' }],
      });
      if (url.endsWith('/api/discover/servers/one')) return new Promise(resolve => { completeFirst = resolve; });
      if (url.endsWith('/api/discover/servers/two')) return json({ id: 'two', name: 'Second community', channels: [] });
      return json({});
    },
  });
  await settle();
  const [first, second] = findAll(parts['[data-dir-results]'], 'BUTTON');
  first.click(); second.click();
  await settle();
  completeFirst(await json({ id: 'one', name: 'Old private preview', channels: [] }));
  await settle();
  assert.deepEqual(findAll(parts['[data-dir-preview]'], 'H2').map(node => node.textContent), ['Second community']);
  assert.ok(calls.some(({ url, cache }) => url.endsWith('/api/discover/servers/two') && cache === 'no-store'));
});

test('a community removed from Discover cannot remain in the card list after preview', async () => {
  const { parts } = runDirectory({
    apiMeta: 'https://api.example.test',
    fetch: url => {
      if (url.endsWith('/api/discover/servers/one')) return Promise.resolve({
        ok: false, status: 404,
        text: () => Promise.resolve(JSON.stringify({ error: { code: 'SERVER_NOT_FOUND', message: 'server not found' } })),
      });
      if (url.includes('/api/discover/servers?')) return json(LISTING);
      return json({});
    },
  });
  await settle();
  const card = findAll(parts['[data-dir-results]'], 'BUTTON')[0];
  assert.ok(card); card.click();
  await settle();
  assert.equal(findAll(parts['[data-dir-results]'], 'H3').length, 0);
  assert.equal(findAll(parts['[data-dir-preview]'], 'H2').length, 0);
});
