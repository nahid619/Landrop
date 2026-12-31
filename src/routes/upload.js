const express = require('express');
const fs = require('fs');
const path = require('path');
const { fail, run } = require('../middleware/errorHandler');
const { existing, rootOf } = require('../lib/safePath');
const { cleanName, moveIn } = require('../lib/names');

// Pieces wait in the shared folder itself (hidden), so a finished 20 GB file is only renamed, not copied.
const TEMP = '.landrop-uploads';
const DAY = 24 * 60 * 60 * 1000;
const MAX_PIECE = 16 * 1024 * 1024;

module.exports = function createUploadRouter(share) {
  const router = express.Router();
  const queue = new Map(); // one piece at a time for each file
  const finished = new Map(); // so a repeated last piece gets the same answer, and not a second file

  function inTurn(id, work) {
    const turn = (queue.get(id) || Promise.resolve()).catch(() => {}).then(work);
    queue.set(id, turn);
    const clear = () => { if (queue.get(id) === turn) queue.delete(id); };
    turn.then(clear, clear);
    return turn;
  }

  async function sweep(dir) {
    for (const [key, f] of finished) if (Date.now() - f.at > DAY) finished.delete(key);
    for (const n of await fs.promises.readdir(dir).catch(() => [])) {
      const p = path.join(dir, n);
      const s = await fs.promises.stat(p).catch(() => null);
      if (s && Date.now() - s.mtimeMs > DAY) await fs.promises.rm(p, { force: true }).catch(() => {});
    }
  }

  function read(req) {
    const { uploadId = '', run: attempt = '', share: shareId, name = '', path: folder = '' } = req.query;
    const size = Number(req.query.size);
    if (!/^[\w-]{8,100}$/.test(uploadId) || !/^[\w-]{0,60}$/.test(attempt) || !name || typeof name !== 'string') throw fail(400, 'The upload could not be read.');
    if (!Number.isSafeInteger(size) || size < 0) throw fail(400, 'The size of the file is missing.');
    const root = rootOf(share);
    if (shareId && shareId !== share.id()) throw fail(409, 'The shared folder was changed. Load the page again.', { stop: true });
    return { id: uploadId, key: `${uploadId}/${attempt}`, size, name, folder, dir: path.join(root, TEMP), temp: path.join(root, TEMP, uploadId) };
  }

  /** What is already here? So an upload continues where it stopped. */
  router.get('/status', run(async (req, res) => {
    const u = read(req);
    const { stat } = await existing(share, u.folder);
    if (!stat.isDirectory()) throw fail(400, 'The target folder does not exist.', { stop: true });
    await sweep(u.dir);
    const done = finished.get(u.key);
    if (done) return res.json({ done: true, name: done.name });
    const have = await fs.promises.stat(u.temp).then((s) => s.size, () => 0);
    if (have > u.size) { await fs.promises.rm(u.temp, { force: true }); return res.json({ received: 0 }); }
    const disk = await fs.promises.statfs(rootOf(share)).catch(() => null);
    if (disk && disk.bavail * disk.bsize < u.size - have) throw fail(507, 'There is not enough free space on the computer for this file.', { stop: true });
    res.json({ received: have });
  }));

  /** One piece. Each piece says where it belongs, so sending it again can never damage the file. */
  router.post('/chunk', express.raw({ limit: MAX_PIECE, type: () => true }), run(async (req, res) => {
    const u = read(req);
    const offset = Number(req.query.offset);
    const piece = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (!Number.isSafeInteger(offset) || offset < 0 || offset + piece.length > u.size) throw fail(400, 'This piece does not fit the file.');

    res.json(await inTurn(u.id, async () => {
      const done = finished.get(u.key);
      if (done) return { done: true, name: done.name };
      const { full: folder, stat } = await existing(share, u.folder);
      if (!stat.isDirectory()) throw fail(400, 'The target folder does not exist.', { stop: true });

      let have = await fs.promises.stat(u.temp).then((s) => s.size, () => 0);
      if (offset > have) return { received: have }; // a piece is missing before this one: the browser goes back
      try {
        await fs.promises.mkdir(u.dir, { recursive: true });
        const f = await fs.promises.open(u.temp, have || offset ? 'r+' : 'w');
        try {
          for (let at = 0; at < piece.length;) at += (await f.write(piece, at, piece.length - at, offset + at)).bytesWritten;
          have = (await f.stat()).size;
        } finally { await f.close(); }
      } catch (err) {
        if (err.code === 'ENOSPC') throw fail(507, 'The disk of the computer is full.', { stop: true });
        if (['EACCES', 'EPERM', 'EROFS'].includes(err.code)) throw fail(403, 'LANDrop is not allowed to save files in this folder.', { stop: true });
        throw err;
      }
      if (have < u.size) return { received: have };

      const name = await moveIn(u.temp, folder, cleanName(u.name));
      finished.set(u.key, { name, at: Date.now() });
      await fs.promises.rmdir(u.dir).catch(() => {}); // goes away when it is empty
      return { done: true, name };
    }));
  }));

  return router;
};
