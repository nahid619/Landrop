const express = require('express');
const fs = require('fs');
const path = require('path');
const { fail, run } = require('../middleware/errorHandler');
const { existing, isHidden } = require('../lib/safePath');
const { categoryFor } = require('../lib/fileTypes');

module.exports = function createFilesRouter(share) {
  const router = express.Router();

  router.get('/', run(async (req, res) => {
    const relative = req.query.path || '';
    const { full, stat } = await existing(share, relative);
    if (!stat.isDirectory()) throw fail(400, 'This path is a file, not a folder.');

    let names;
    try { names = (await fs.promises.readdir(full)).filter((n) => !isHidden(n)); } catch { throw fail(403, 'LANDrop is not allowed to open this folder.'); }

    const items = [];
    for (let i = 0; i < names.length; i += 100) {
      const part = await Promise.all(names.slice(i, i + 100).map(async (name) => {
        // A broken shortcut or a locked file must not break the whole list.
        const s = await fs.promises.stat(path.join(full, name)).catch(() => null);
        if (!s || !(s.isDirectory() || s.isFile())) return null;
        const folder = s.isDirectory();
        return { name, type: folder ? 'folder' : 'file', category: folder ? 'folder' : categoryFor(name), size: folder ? null : s.size, modifiedAt: s.mtime };
      }));
      items.push(...part.filter(Boolean));
    }
    items.sort((a, b) => (a.type !== b.type ? (a.type === 'folder' ? -1 : 1) : a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true })));
    res.json({ path: relative, share: share.id(), items });
  }));

  return router;
};
