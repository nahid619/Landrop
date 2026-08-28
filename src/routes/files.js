const express = require('express');
const fs = require('fs');
const path = require('path');
const { resolveExistingSafePath } = require('../lib/safePath');
const { categoryFor } = require('../lib/fileTypes');

function createFilesRouter(storageRoot) {
  const router = express.Router();

  router.get('/', (req, res) => {
    const relativePath = req.query.path || '';
    const resolved = resolveExistingSafePath(storageRoot, relativePath);

    if (!resolved.ok) {
      return res.status(resolved.notFound ? 404 : 400).json({ error: resolved.error });
    }
    if (!resolved.stat.isDirectory()) {
      return res.status(400).json({ error: 'That path is a file, not a folder.' });
    }

    let entries;
    try {
      entries = fs.readdirSync(resolved.absolutePath, { withFileTypes: true });
    } catch (err) {
      return res.status(500).json({ error: 'Could not read that folder.' });
    }

    const items = entries
      .filter((entry) => !entry.name.startsWith('.'))
      .map((entry) => {
        const entryAbsolutePath = path.join(resolved.absolutePath, entry.name);
        const stat = fs.statSync(entryAbsolutePath);
        const isDirectory = entry.isDirectory();
        return {
          name: entry.name,
          type: isDirectory ? 'folder' : 'file',
          category: isDirectory ? 'folder' : categoryFor(entry.name),
          size: isDirectory ? null : stat.size,
          modifiedAt: stat.mtime,
        };
      })
      .sort((a, b) => {
        if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      });

    res.json({ path: relativePath, items });
  });

  return router;
}

module.exports = createFilesRouter;
