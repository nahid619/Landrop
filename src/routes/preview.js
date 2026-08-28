const express = require('express');
const fs = require('fs');
const { resolveExistingSafePath } = require('../lib/safePath');
const { categoryFor, languageFor } = require('../lib/fileTypes');
const { markdownToHtml, docxToHtml } = require('../lib/renderers');

const MAX_INLINE_TEXT_BYTES = 2 * 1024 * 1024; // 2MB

function createPreviewRouter(storageRoot) {
  const router = express.Router();

  router.get('/', async (req, res, next) => {
    const relativePath = req.query.path || '';
    const resolved = resolveExistingSafePath(storageRoot, relativePath);

    if (!resolved.ok) {
      return res.status(resolved.notFound ? 404 : 400).json({ error: resolved.error });
    }
    if (resolved.stat.isDirectory()) {
      return res.status(400).json({ error: 'Cannot preview a folder.' });
    }

    const category = categoryFor(relativePath);
    const streamUrl = `/api/stream?path=${encodeURIComponent(relativePath)}`;

    try {
      switch (category) {
        case 'markdown': {
          if (resolved.stat.size > MAX_INLINE_TEXT_BYTES) {
            return res.json({ type: 'unsupported', reason: 'File too large to preview inline.', downloadUrl: `/api/download?path=${encodeURIComponent(relativePath)}` });
          }
          const text = fs.readFileSync(resolved.absolutePath, 'utf-8');
          return res.json({ type: 'markdown', html: markdownToHtml(text) });
        }

        case 'code': {
          if (resolved.stat.size > MAX_INLINE_TEXT_BYTES) {
            return res.json({ type: 'unsupported', reason: 'File too large to preview inline.', downloadUrl: `/api/download?path=${encodeURIComponent(relativePath)}` });
          }
          const text = fs.readFileSync(resolved.absolutePath, 'utf-8');
          return res.json({ type: 'code', content: text, language: languageFor(relativePath) });
        }

        case 'jsx': {
          if (resolved.stat.size > MAX_INLINE_TEXT_BYTES) {
            return res.json({ type: 'unsupported', reason: 'File too large to preview inline.', downloadUrl: `/api/download?path=${encodeURIComponent(relativePath)}` });
          }
          const text = fs.readFileSync(resolved.absolutePath, 'utf-8');
          const isTsx = relativePath.toLowerCase().endsWith('.tsx');
          return res.json({ type: 'jsx', content: text, language: languageFor(relativePath), isTsx });
        }

        case 'docx': {
          const buffer = fs.readFileSync(resolved.absolutePath);
          const html = await docxToHtml(buffer);
          return res.json({ type: 'docx', html });
        }

        case 'html':
          return res.json({ type: 'html', streamUrl });

        case 'image':
        case 'video':
        case 'audio':
        case 'pdf':
          return res.json({ type: category, streamUrl });

        default:
          return res.json({ type: 'unsupported', downloadUrl: `/api/download?path=${encodeURIComponent(relativePath)}` });
      }
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = createPreviewRouter;
