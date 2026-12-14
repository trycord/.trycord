'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = path.join(__dirname, '..');
const page = fs.readFileSync(path.join(source, 'developers.html'), 'utf8');

test('the slash-path static document matches the public developer portal', () => {
  assert.equal(fs.readFileSync(path.join(source, 'developers', 'index.html'), 'utf8'), page);
  assert.match(page, /<h1>Build a Trycord bot\.<\/h1>/);
  assert.match(page, /href="\/developers\/console\/applications">Open Developer Portal</);
  assert.match(page, /id="the-api-reference"/);
  assert.match(page, /id="the-sdk-trycord-botjs"/);
});

test('instance-specific developer links resolve without requesting either contract', async () => {
  const links = ['openapi.json', 'scopes', 'not-an-allowed-path'].map(endpoint => ({
    getAttribute: () => endpoint,
    href: '',
  }));
  vm.runInNewContext(fs.readFileSync(path.join(source, 'js', 'developer-portal.js'), 'utf8'), {
    URL,
    document: { querySelectorAll: () => links },
    window: { TrycordApi: { apiBase: () => Promise.resolve('http://127.0.0.1:9981') } },
  });
  await Promise.resolve();
  assert.equal(links[0].href, 'http://127.0.0.1:9981/api/v1/openapi.json');
  assert.equal(links[1].href, 'http://127.0.0.1:9981/api/v1/scopes');
  assert.equal(links[2].href, '');
});
