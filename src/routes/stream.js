const express = require('express');
const mime = require('mime-types');
const { resolveExistingSafePath } = require('../lib/safePath');
const { streamFile } = require('../lib/rangeStream');

function createStreamRouter(storageRoot) {
  const router = express.Router();

  router.get('/stream', (req, res) => {
    const relativePath = req.query.path || '';
    const resolved = resolveExistingSafePath(storageRoot, relativePath);

    if (!resolved.ok) {
      return res.status(resolved.notFound ? 404 : 400).json({ error: resolved.error });
    }
    if (resolved.stat.isDirectory()) {
      return res.status(400).json({ error: 'Cannot stream a folder.' });
    }

    const mimeType = mime.lookup(resolved.absolutePath) || 'application/octet-stream';
    streamFile(req, res, resolved.absolutePath, mimeType);
  });

  router.get('/download', (req, res) => {
    const relativePath = req.query.path || '';
    const resolved = resolveExistingSafePath(storageRoot, relativePath);

    if (!resolved.ok) {
      return res.status(resolved.notFound ? 404 : 400).json({ error: resolved.error });
    }
    if (resolved.stat.isDirectory()) {
      return res.status(400).json({ error: 'Cannot download a folder.' });
    }

    const mimeType = mime.lookup(resolved.absolutePath) || 'application/octet-stream';
    const downloadName = relativePath.split('/').pop();
    streamFile(req, res, resolved.absolutePath, mimeType, { forceDownload: true, downloadName });
  });

  return router;
}

module.exports = createStreamRouter;
