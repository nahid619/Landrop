const express = require('express');
const mime = require('mime-types');
const path = require('path');
const { run } = require('../middleware/errorHandler');
const { existingFile, rootOf } = require('../lib/safePath');
const { attachment } = require('../lib/names');

// A web page or SVG from the shared folder may run its own scripts, but cut off from LANDrop:
// it cannot read your other files or change anything.
const CUT_OFF = 'sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-modals allow-downloads';
const ACTIVE = /html|xml|svg/i;

/** Sends a file. Express answers Range requests, so a video starts at once, seeking jumps, and a broken download can continue. */
function sendFile(req, res, next, full, headers = {}) {
  const type = mime.lookup(full) || 'application/octet-stream';
  const text = /^(text\/|application\/(json|javascript|xml))/.test(type);
  res.set({ 'Content-Type': text ? `${type}; charset=utf-8` : type, 'Cache-Control': 'no-cache', ...(ACTIVE.test(type) ? { 'Content-Security-Policy': CUT_OFF } : {}), ...headers });
  res.sendFile(path.basename(full), { root: path.dirname(full), dotfiles: 'allow', cacheControl: false }, (err) => {
    if (!err || res.headersSent || err.code === 'ECONNABORTED') return; // the other device stopped: normal when seeking in a video
    next(err);
  });
}

module.exports = function createStreamRouter(share) {
  const router = express.Router();

  router.get('/stream', run(async (req, res, next) => {
    const { full } = await existingFile(share, req.query.path || '');
    sendFile(req, res, next, full);
  }));

  router.get('/download', run(async (req, res, next) => {
    const { full } = await existingFile(share, req.query.path || '');
    sendFile(req, res, next, full, { 'Content-Disposition': attachment(path.basename(full)) });
  }));

  // The same file under a normal address, so an HTML page finds its own CSS, pictures and scripts next to it.
  router.get('/page/*', run(async (req, res, next) => {
    rootOf(share);
    const { full } = await existingFile(share, req.params[0]);
    sendFile(req, res, next, full);
  }));

  return router;
};
