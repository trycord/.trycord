'use strict';

const messages = {
  400: ['This request couldn’t be read', 'Check the address and try again.'],
  401: ['Sign in to continue', 'This page needs an active Trycord session.'],
  403: ['You don’t have access', 'If you expected access, check your account or contact the instance operator.'],
  404: ['This page isn’t here', 'The address may have changed, or the page may have been removed.'],
  405: ['This action isn’t supported here', 'Open Trycord and try the action from the app.'],
  410: ['This page is gone', 'The page is no longer available at this address.'],
  413: ['That request is too large', 'Try again with a smaller file or less content.'],
  429: ['Too many requests', 'Wait a moment before trying again.'],
  500: ['Something went wrong', 'Trycord couldn’t load this page. If it keeps happening, check the instance status.'],
  502: ['Trycord couldn’t reach the service', 'The service did not answer as expected. Check its status or try again.'],
  503: ['We’ll be right back', 'This service is temporarily unavailable. Try again shortly or check its status.'],
  504: ['The service took too long to answer', 'Check the instance status or try again.'],
};

function errorDocument(status) {
  const code = Number.isInteger(status) && status >= 400 && status <= 599 ? status : 500;
  const [title, detail] = messages[code] || (code < 500 ? messages[400] : messages[500]);
  const action = code === 401 ? '<a class="primary" href="/login">Sign in</a>'
    : code >= 500 ? '<a class="primary" href="">Try again</a>'
    : '<a class="primary" href="/">Back to Trycord</a>';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer">
<title>${title} | Trycord</title>
<style>
:root{color-scheme:light dark;--ground:#fcf8f6;--ink:#221b1d;--dim:#62595d;--edge:#6b535b40;--accent:#ac3016;--wash:#ff957437}
@media(prefers-color-scheme:dark){:root{--ground:#171519;--ink:#f7eeee;--dim:#b4a8ae;--edge:#d8b8c146;--accent:#ff9b80;--wash:#bd42233c}}
*{box-sizing:border-box}body{margin:0;color:var(--ink);background:radial-gradient(ellipse at 10% 12%,var(--wash),transparent 58%),var(--ground);font:1rem/1.6 "Manrope",system-ui,sans-serif}
main{width:min(calc(100% - 2rem),53rem);margin-inline:auto;min-height:100svh;display:grid;align-content:center;padding-block:2rem}
.mark{display:flex;align-items:center;gap:.55rem;font-weight:750;margin:0 0 2.25rem}.mark svg{color:var(--accent);width:1.55rem;height:1.55rem}
section{padding-block:1.6rem;border-block:1px solid var(--edge)}.code,.details{font-size:.875rem;color:var(--dim);margin:0}
h1{font-size:clamp(2.9rem,8vw,5.75rem);letter-spacing:-.07em;line-height:.98;margin:.8rem 0 1rem;max-width:16ch;text-wrap:balance;overflow-wrap:anywhere}
.details{max-width:54ch;font-size:1.1rem}nav{display:flex;flex-wrap:wrap;gap:.5rem .85rem;margin-top:1.4rem}
a{display:inline-flex;align-items:center;min-height:44px;padding:.4rem .8rem;border:1px solid transparent;border-radius:999px;color:var(--accent);text-decoration:none;font-weight:680}
a.primary{border-color:var(--edge);color:var(--ink)}a:hover{border-color:var(--accent)}a:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
</style></head>
<body><main>
<p class="mark"><svg viewBox="0 0 100 100" aria-hidden="true"><path fill="currentColor" d="M50 9 88 78H65L50 56 35 78H12Z"/></svg>Trycord</p>
<section aria-labelledby="heading"><p class="code">Error ${code}</p><h1 id="heading">${title}</h1><p class="details">${detail}</p>
<nav aria-label="What to do next">${action}<a href="/status">Service status</a><a href="/support">Get help</a></nav>
</section></main></body></html>`;
}

function wantsErrorDocument(req) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  const path = String(req.path || req.url || '').split('?')[0];
  if (/^\/(?:api|uploads|ws)(?:\/|$)/i.test(path) || /\.(?!html?$)[a-z0-9]+$/i.test(path)) return false;
  const destination = req.get('Sec-Fetch-Dest');
  return (!destination || destination === 'document') && /(?:^|,)\s*text\/html\s*(?:;|,|$)/i.test(req.get('Accept') || '')
    && req.accepts('html') === 'html';
}

function sendErrorDocument(req, res, status) {
  if (!wantsErrorDocument(req)) return false;
  res.status(status).set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex' })
    .type('html').send(errorDocument(status));
  return true;
}

module.exports = { errorDocument, sendErrorDocument, wantsErrorDocument };
