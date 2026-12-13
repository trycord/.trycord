'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../js/site.js'), 'utf8');

function harness() {
  let focused = null;
  let left = 770;
  const styles = new Map();
  function node(parent = null) {
    const events = {};
    const attributes = new Map();
    return {
      parent,
      contains(target) { for (let item = target; item; item = item.parent) if (item === this) return true; return false; },
      addEventListener(name, fn) { (events[name] ||= []).push(fn); },
      fire(name, event = {}) { for (const fn of events[name] || []) fn(event); },
      setAttribute(key, value) { attributes.set(key, value); },
      getAttribute(key) { return attributes.get(key) ?? null; },
      removeAttribute(key) { attributes.delete(key); },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      closest() { return null; },
      focus() { focused = this; },
      classList: { add() {} },
    };
  }
  const header = node();
  const menuToggle = node(header);
  const nav = node(header);
  const group = node(nav);
  const trigger = node(group);
  const panel = node(group);
  const first = node(panel);
  const last = node(panel);
  const html = node();
  html.clientWidth = 1024;
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-haspopup', 'true');
  panel.style = { removeProperty: key => styles.delete(key), setProperty: (key, value) => styles.set(key, value) };
  panel.getBoundingClientRect = () => ({ left, right: left + 270 });
  group.querySelector = query => query === '[data-nav-trigger]' ? trigger : query === '.nav-menu' ? panel : null;
  group.querySelectorAll = query => query === '.nav-menu a' ? [first, last] : [];
  const doc = node();
  doc.querySelectorAll = query => query === '[data-nav-group]' ? [group] : [];
  doc.querySelector = query => query === '[data-menu-toggle]' ? menuToggle : query === '.site-header' ? header : null;
  doc.getElementById = id => id === 'site-nav' ? nav : null;
  doc.documentElement = html;
  Object.defineProperty(doc, 'activeElement', { get: () => focused });
  const window = node();
  window.location = { pathname: '/' };
  window.getComputedStyle = () => ({ position: 'absolute' });
  window.matchMedia = query => ({ matches: query === '(hover: hover)', addEventListener() {} });
  vm.runInNewContext(source, {
    document: doc, window, localStorage: { getItem: () => null }, setTimeout, clearTimeout,
  });
  return { doc, window, menuToggle, group, trigger, panel, first, last, styles,
    focused: () => focused, setLeft: value => { left = value; } };
}

test('wide navigation fits the viewport and a click pins a hovered dropdown', () => {
  const ui = harness();
  assert.equal(ui.trigger.getAttribute('aria-haspopup'), null);
  assert.equal(ui.trigger.getAttribute('aria-controls'), ui.panel.id);
  ui.group.fire('pointerenter', { pointerType: 'mouse' });
  assert.equal(ui.styles.get('--nav-shift'), '-28px');
  assert.equal(ui.trigger.getAttribute('aria-expanded'), 'true');
  ui.trigger.fire('click');
  assert.equal(ui.trigger.getAttribute('aria-expanded'), 'true');
  assert.equal(ui.group.getAttribute('data-nav-open-mode'), 'click');
  ui.setLeft(550);
  ui.window.fire('resize');
  assert.equal(ui.styles.has('--nav-shift'), false);
  ui.trigger.fire('click');
  assert.equal(ui.trigger.getAttribute('aria-expanded'), 'false');
});

test('arrow controls focus menu links and Escape closes one mobile level at a time', () => {
  const ui = harness();
  ui.menuToggle.fire('click');
  assert.equal(ui.menuToggle.getAttribute('aria-label'), 'Close menu');
  ui.trigger.fire('keydown', { key: 'ArrowDown', preventDefault() {} });
  assert.equal(ui.focused(), ui.first);
  ui.trigger.fire('keydown', { key: 'ArrowUp', preventDefault() {} });
  assert.equal(ui.focused(), ui.last);
  let stop = false;
  ui.group.fire('keydown', { key: 'Escape', preventDefault() {}, stopPropagation() { stop = true; } });
  assert.equal(stop, true);
  assert.equal(ui.trigger.getAttribute('aria-expanded'), 'false');
  assert.equal(ui.menuToggle.getAttribute('aria-expanded'), 'true');
  assert.equal(ui.focused(), ui.trigger);
  ui.doc.fire('keydown', { key: 'Escape', preventDefault() {} });
  assert.equal(ui.menuToggle.getAttribute('aria-label'), 'Open menu');
  assert.equal(ui.focused(), ui.menuToggle);
});
