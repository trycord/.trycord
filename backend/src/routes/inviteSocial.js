'use strict';
const express = require('express');
const rateLimit = require('../middleware/ratelimit');
const social = require('../services/inviteSocial');
const router = express.Router();
const limit = rateLimit({ windowMs: 60000, max: 90, key: 'public-invite-social' });
const privateHeaders = (res) => res.set({
  'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff',
});
router.get('/:code/social', limit, async (req, res, next) => {
  privateHeaders(res);
  try {
    const data = await social.metadata(req.params.code);
    if (!data) return res.status(404).json({ error: 'Preview unavailable' });
    return res.json(data);
  } catch (error) { next(error); }
});
router.get('/:code/social/:kind', limit, async (req, res, next) => {
  privateHeaders(res);
  try {
    const data = await social.image(req.params.code, req.params.kind);
    if (!data) return res.status(404).end();
    res.set({ 'Content-Type': data.media.mime, 'Content-Length': String(data.media.size),
      'Cross-Origin-Resource-Policy': 'cross-origin' });
    if (req.method === 'HEAD') return res.end();
    const stream = data.open();
    res.once('close', () => stream.destroy());
    stream.once('error', () => {
      if (!res.headersSent) { res.removeHeader('Content-Length'); res.status(404).end(); }
      else res.destroy();
    });
    stream.pipe(res);
  } catch (error) { next(error); }
});
module.exports = router;
