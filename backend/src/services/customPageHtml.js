// Custom page markup is a small, deliberately passive HTML dialect. It never
// runs in the app document: even validated output is rendered in an opaque
// sandbox, with no script, form, network resource or storage access.
const parse5 = require('parse5');
const cssTree = require('css-tree');
const TAGS = new Set('article section div header footer main aside h1 h2 h3 h4 h5 h6 p span strong b em i u s del small sub sup mark code pre blockquote cite br hr ul ol li dl dt dd a table caption thead tbody tfoot tr th td colgroup col details summary figure figcaption'.split(' '));
const VOID = new Set(['br', 'hr', 'col']);
const PROPERTIES = new Set(('color background background-color background-image background-position background-size background-repeat opacity box-sizing display flex flex-direction flex-wrap flex-flow flex-grow flex-shrink flex-basis align-items align-content align-self justify-content justify-items justify-self place-items place-content gap row-gap column-gap grid grid-template-columns grid-template-rows grid-auto-flow grid-auto-columns grid-auto-rows grid-column grid-row grid-area grid-template-areas order width min-width max-width height min-height max-height aspect-ratio margin margin-top margin-right margin-bottom margin-left margin-inline margin-block padding padding-top padding-right padding-bottom padding-left padding-inline padding-block border border-width border-style border-color border-top border-right border-bottom border-left border-radius box-shadow font font-family font-size font-weight font-style line-height letter-spacing text-align text-decoration text-transform text-wrap overflow-wrap word-break white-space text-overflow overflow overflow-x overflow-y list-style-type border-collapse border-spacing table-layout vertical-align cursor accent-color').split(' '));
const FUNCTIONS = new Set('var calc min max clamp repeat minmax fit-content rgb rgba hsl hsla hwb oklab oklch linear-gradient radial-gradient conic-gradient color-mix color'.split(' '));
const SANDBOX = 'allow-popups allow-popups-to-escape-sandbox';
const MAX_HTML = 24000, MAX_CSS = 12000;
function bad(message) { const error = new Error('Custom HTML: ' + message); error.code = 'VALIDATION_ERROR'; throw error; }
const escape = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
function link(raw) {
  const value = raw.trim();
  if (!value || value.length > 1000 || /[\u0000-\u0020\u007f\\]/.test(value)) bad('link target contains an invalid character');
  if (value.startsWith('#')) return value;
  if (value.startsWith('/') && !value.startsWith('//')) return value;
  try {
    const url = new URL(value);
    if ((url.protocol === 'https:' || url.protocol === 'http:') && url.hostname && !url.username && !url.password) return url.href;
    if (url.protocol === 'mailto:' && !url.search && !url.hash) return url.href;
  } catch {}
  bad('use a site-relative, HTTP(S), or plain mailto link');
}
function cleanCss(input, context = 'stylesheet') {
  if (typeof input !== 'string' || input.length > MAX_CSS) bad('CSS must be text of at most ' + MAX_CSS + ' characters');
  // No raw delimiters can ever break out of a style element. Escapes are
  // excluded to make the value and property allowlists unambiguous.
  if (/[<>\\\u0000]/.test(input)) bad('CSS cannot contain angle brackets, escapes or null bytes');
  let tree;
  try { tree = cssTree.parse(input, { context, onParseError: error => { bad('CSS syntax: ' + error.message); } }); }
  catch (error) { if (error.code === 'VALIDATION_ERROR') throw error; bad('CSS syntax: ' + error.message); }
  let count = 0;
  cssTree.walk(tree, node => {
    if (++count > 4000) bad('CSS is too complex; split or simplify the block');
    if (node.type === 'Raw' || node.type === 'Url') bad('CSS URLs and unparsed expressions are not allowed');
    if (node.type === 'Atrule' && node.name.toLowerCase() !== 'media') bad('only @media rules are allowed; remove @' + node.name);
    if (node.type === 'Declaration') {
      const property = node.property.toLowerCase();
      if (!PROPERTIES.has(property) && !/^--[a-z][a-z0-9-]{0,60}$/.test(property)) bad('CSS property "' + property + '" is not allowed');
      if (node.important) bad('remove !important; styles are already isolated');
    }
    if (node.type === 'Function' && !FUNCTIONS.has(node.name.toLowerCase())) bad('CSS function "' + node.name + '" is not allowed');
  });
  const clean = cssTree.generate(tree);
  if (/[<>\\]/.test(clean)) bad('CSS contains an unsafe delimiter');
  return clean;
}
function cleanHtml(html) {
  if (typeof html !== 'string' || !html.trim() || html.length > MAX_HTML) bad('enter HTML source of 1–' + MAX_HTML + ' characters');
  let parseError;
  const root = parse5.parseFragment(html, { onParseError: err => { parseError ||= err; } });
  if (parseError) bad('HTML syntax at line ' + parseError.startLine + ': ' + parseError.code);
  let count = 0;
  function render(node, depth) {
    if (++count > 1200 || depth > 30) bad('HTML is too complex; simplify the nesting');
    if (node.nodeName === '#text') return escape(node.value);
    if (node.nodeName === '#comment') return '';
    const tag = node.tagName;
    if (node.namespaceURI !== 'http://www.w3.org/1999/xhtml' || !TAGS.has(tag)) {
      bad('element <' + (tag || node.nodeName) + '> is not allowed; use passive content and the separate CSS field');
    }
    const attrs = [];
    for (const attr of node.attrs || []) {
      const name = attr.name;
      let value = attr.value;
      if (attr.namespace || value.length > 2000) bad('invalid attribute ' + name);
      if (name === 'style') value = cleanCss(value, 'declarationList');
      else if (name === 'href' && tag === 'a') value = link(value);
      else if (name === 'open' && tag === 'details') value = '';
      else if (['colspan','rowspan','span'].includes(name) && ['td','th','col','colgroup'].includes(tag)) {
        if (!/^[1-9]\d?$/.test(value) || Number(value) > 24) bad('table spans must be between 1 and 24');
      } else if (name === 'scope' && tag === 'th') {
        if (!['col','row','colgroup','rowgroup'].includes(value)) bad('invalid table header scope');
      } else if (name === 'class' || name === 'id') {
        if (!/^[a-zA-Z0-9_\-\s]{1,200}$/.test(value)) bad('invalid ' + name + ' value');
      } else if (!['title','aria-label','aria-labelledby','aria-describedby'].includes(name)) bad('attribute "' + name + '" is not allowed on <' + tag + '>');
      attrs.push(' ' + name + '="' + escape(value) + '"');
    }
    if (tag === 'a' && (node.attrs || []).some(a => a.name === 'href' && !a.value.startsWith('#'))) {
      attrs.push(' target="_blank" rel="noopener noreferrer"');
    }
    // Generated target/rel must not become an author-editable attribute on the
    // stored source, so only set them at rendering, not normalization.
    return '<' + tag + attrs.join('') + '>' + (VOID.has(tag) ? '' : (node.childNodes || []).map(n => render(n, depth + 1)).join('') + '</' + tag + '>');
  }
  return (root.childNodes || []).map(n => render(n,0)).join('');
}
function normalise(raw) {
  const html = raw.html;
  const css = raw.css == null ? '' : raw.css;
  const height = raw.height == null || raw.height === '' ? 480 : Number(raw.height);
  if (!Number.isInteger(height) || height < 160 || height > 1600) bad('height must be a whole number between 160 and 1600 pixels');
  cleanHtml(html); cleanCss(css);
  // Preserve editable author source exactly. The renderer revalidates and
  // reconstructs it on every read, rather than trusting persisted strings.
  return { type: 'custom-html', html, css, height };
}
const THEME = `:root{color-scheme:dark;--tc-brand:#FF4D24;--tc-brand-hover:#FF6A45;--tc-bg:#1A1C21;--tc-bg-deep:#121316;--tc-surface:#22242B;--tc-surface-hover:#2A2D35;--tc-border:#2C2F36;--tc-text:#F6F5F3;--tc-text-muted:#A2A6B0;--tc-text-on-brand:#fff;--tc-radius-sm:6px;--tc-radius-md:10px;--tc-radius-lg:14px;--tc-radius-xl:22px;--tc-space-2:8px;--tc-space-4:16px;--tc-space-6:24px;--color-background:var(--tc-bg);--color-surface:var(--tc-surface);--color-border:var(--tc-border);--color-text-primary:var(--tc-text);--color-text-secondary:var(--tc-text-muted);--color-accent:var(--tc-brand);--color-on-accent:var(--tc-text-on-brand);--tc-font-sans:Manrope,system-ui,sans-serif}
@media(prefers-color-scheme:light){:root{color-scheme:light;--tc-bg:#F4F5F7;--tc-bg-deep:#fff;--tc-surface:#fff;--tc-surface-hover:#EBEDF1;--tc-border:#E3E5EA;--tc-text:#1B1C21;--tc-text-muted:#62666F}}
*{box-sizing:border-box}html{overflow:auto}body{margin:0;padding:12px;background:transparent;color:var(--tc-text);font:1rem/1.6 var(--tc-font-sans);overflow-wrap:anywhere}a{color:var(--tc-brand-hover)}table{width:100%;border-collapse:collapse}th,td{border:1px solid var(--tc-border);padding:.5rem}details{border:1px solid var(--tc-border);border-radius:var(--tc-radius-md);padding:.65rem;margin-block:.5rem}summary{cursor:pointer;font-weight:600}pre{white-space:pre-wrap}`;
function documentFor(raw) {
  const block = normalise(raw);
  return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; form-action \'none\'; base-uri \'none\'"><style>' + THEME + '\n' + cleanCss(block.css) + '</style></head><body>' + cleanHtml(block.html) + '</body></html>';
}
function render(raw) {
  const block = normalise(raw);
  return '<iframe class="page-custom-html" title="Custom HTML content" width="100%" height="' + block.height + '" sandbox="' + SANDBOX + '" referrerpolicy="no-referrer" srcdoc="' + escape(documentFor(block)) + '"></iframe>';
}
module.exports = { normalise, render, documentFor, cleanHtml, cleanCss, SANDBOX };
