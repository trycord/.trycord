'use strict';
const CODE = '[a-zA-Z0-9][a-zA-Z0-9-]{1,22}[a-zA-Z0-9]';
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
function codeFromPath(path) {
  return new RegExp('^/invite/(' + CODE + ')/?$').exec(path)?.[1]?.toUpperCase() || null;
}
async function fetchMetadata(apiBase, code) {
  try {
    const r = await fetch(apiBase + '/api/invites/' + encodeURIComponent(code) + '/social', {
      redirect: 'error', signal: AbortSignal.timeout(1500), headers: { Accept: 'application/json' },
    });
    if (!r.ok) return null;
    // The destination is configured by the operator, not by the link or requester.
    return await r.json();
  } catch { return null; }
}
function injectInviteMeta(html, { origin, path, apiBase, code, info }) {
  if (!/<\/head\s*>/i.test(html)) return html;
  const valid = info && typeof info.name === 'string' && info.name.trim();
  const title = valid ? 'Join ' + info.name.trim().slice(0,100) + ' on Trycord' : 'You’re invited to Trycord';
  const count = valid && Number.isSafeInteger(info.memberCount) && info.memberCount >= 0
    ? info.memberCount.toLocaleString('en-US') + (info.memberCount === 1 ? ' member' : ' members') : '';
  const description = valid
    ? [count, typeof info.description === 'string' ? info.description.trim().slice(0,240) : ''].filter(Boolean).join(' · ') || 'Join the community on Trycord.'
    : 'Open the invitation in Trycord to see details and join.';
  const media = apiBase + '/api/invites/' + encodeURIComponent(code) + '/social/';
  const banner = valid && info.banner === true ? media + 'banner' : null;
  const icon = valid && info.icon === true ? media + 'icon' : null;
  const primary = banner || icon || origin + '/assets/trycord-assets/app/trycord-pwa-512.png';
  const attrs = [
    ['og:type','website'], ['og:site_name','Trycord'], ['og:title',title],
    ['og:description',description], ...(valid ? [['og:url',origin+path]] : []), ['og:image',primary],
    ['og:image:alt', banner ? 'Community banner' : icon ? 'Community icon' : 'Trycord'],
    ...(banner && icon ? [['og:image',icon],['og:image:alt','Community icon']] : []),
  ].map(([k,v])=>'<meta property="'+esc(k)+'" content="'+esc(v)+'">');
  attrs.push(...[['twitter:card',banner?'summary_large_image':'summary'],['twitter:title',title],
    ['twitter:description',description],['twitter:image',primary]].map(([k,v])=>'<meta name="'+esc(k)+'" content="'+esc(v)+'">'));
  // Drop default OG/Twitter fields rather than sending two conflicting cards.
  const clean = html.replace(/<meta\b[^>]*\b(?:property|name)\s*=\s*["'](?:og:|twitter:)[^"']*["'][^>]*>/gi,'')
    .replace(/<title\b[^>]*>[\s\S]*?<\/title>/i,()=>'<title>'+esc(title)+'</title>');
  return clean.replace(/<\/head\s*>/i,()=>attrs.join('\n')+'\n</head>');
}
module.exports = { codeFromPath, fetchMetadata, injectInviteMeta };
