const express = require('express');
const fs = require('fs');
const path = require('path');
const { fail, run } = require('../middleware/errorHandler');
const { onlyHost } = require('../middleware/guard');
const { isHidden } = require('../lib/safePath');
const picker = require('../lib/folderPicker');

/** Choosing the shared folder. All of this answers only to the computer that runs LANDrop. */
module.exports = function createHostRouter(share, { storageFolder, pickFolder = picker.pickFolder }) {
  const router = express.Router();
  let open = false;
  router.use(onlyHost, express.json({ limit: '20kb' }));

  const check = async (folder) => {
    if (typeof folder !== 'string' || !folder.trim()) throw fail(400, 'Write the path of a folder.');
    const full = path.resolve(folder.trim().replace(/^"(.*)"$/, '$1')); // Windows copies a path with quotes
    if (!path.isAbsolute(folder.trim().replace(/^"/, ''))) throw fail(400, 'Write the full path, for example D:\\Shared.');
    let stat;
    try { stat = await fs.promises.stat(full); } catch { throw fail(404, 'This folder does not exist.'); }
    if (!stat.isDirectory()) throw fail(400, 'This is a file, not a folder.');
    try { await fs.promises.readdir(full); } catch { throw fail(403, 'LANDrop is not allowed to open this folder.'); }
    return full;
  };

  router.get('/places', (req, res) => res.json({ window: pickFolder.available ? pickFolder.available() : true, places: picker.places(storageFolder) }));

  router.get('/folders', run(async (req, res) => {
    const full = await check(req.query.path);
    const names = (await fs.promises.readdir(full, { withFileTypes: true }));
    const folders = [];
    for (const e of names) {
      if (isHidden(e.name)) continue;
      if (e.isDirectory() || (e.isSymbolicLink() && await fs.promises.stat(path.join(full, e.name)).then((s) => s.isDirectory(), () => false))) folders.push(e.name);
    }
    folders.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true }));
    const parent = path.dirname(full);
    res.json({ path: full, parent: parent === full ? null : parent, folders: folders.slice(0, 2000).map((name) => ({ name, path: path.join(full, name) })) });
  }));

  router.post('/pick', run(async (req, res) => {
    if (open) throw fail(409, 'The folder window is already open. Look behind this window or in the taskbar.');
    open = true;
    let picked;
    try { picked = await pickFolder(); } catch { throw fail(501, 'The folder window could not open. Choose the folder in the list instead.', { useList: true }); } finally { open = false; }
    res.json({ path: picked });
  }));

  router.post('/folder', run(async (req, res) => {
    const full = await check(req.body.path);
    const warning = picker.warningFor(full);
    if (warning && req.body.sure !== true) return res.json({ path: full, warning });
    try { share.set(full); } catch { throw fail(500, 'The choice could not be saved. LANDrop needs permission to write in its own folder.'); }
    res.json({ path: full, done: true });
  }));

  return router;
};
