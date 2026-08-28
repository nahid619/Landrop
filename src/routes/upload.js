const express = require('express');
const multer = require('multer');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { resolveSafePath } = require('../lib/safePath');

const CHUNK_TEMP_DIR = path.join(os.tmpdir(), 'landrop-chunks');
fs.mkdirSync(CHUNK_TEMP_DIR, { recursive: true });

// Best-effort cleanup of abandoned partial uploads (e.g. someone closed the
// tab mid-transfer and never resumed) — anything older than a day gets swept
// on startup so temp disk usage doesn't grow forever.
(function cleanupStaleChunks() {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  try {
    for (const name of fs.readdirSync(CHUNK_TEMP_DIR)) {
      const filePath = path.join(CHUNK_TEMP_DIR, name);
      try {
        const stat = fs.statSync(filePath);
        if (stat.mtimeMs < cutoff) fs.unlinkSync(filePath);
      } catch (err) { /* ignore — file may have been removed concurrently */ }
    }
  } catch (err) { /* tmp dir read failure isn't fatal */ }
})();

// If "photo.jpg" already exists, produce "photo (1).jpg", "photo (2).jpg", etc.
// Never silently overwrite an existing file.
function uniqueFilename(destDir, originalName) {
  const ext = path.extname(originalName);
  const base = path.basename(originalName, ext);
  let candidate = originalName;
  let n = 1;
  while (fs.existsSync(path.join(destDir, candidate))) {
    candidate = `${base} (${n})${ext}`;
    n += 1;
  }
  return candidate;
}

// fs.rename fails with EXDEV if the temp dir and storage root are on
// different filesystems/drives (common — os.tmpdir() often isn't on the
// same disk as wherever someone points STORAGE_ROOT). Fall back to a
// copy + delete in that case.
function moveFile(src, dest, cb) {
  fs.rename(src, dest, (err) => {
    if (!err) return cb(null);
    if (err.code !== 'EXDEV') return cb(err);
    const readStream = fs.createReadStream(src);
    const writeStream = fs.createWriteStream(dest);
    readStream.on('error', cb);
    writeStream.on('error', cb);
    writeStream.on('finish', () => fs.unlink(src, () => cb(null)));
    readStream.pipe(writeStream);
  });
}

function sanitizeUploadId(id) {
  return String(id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 200);
}

function chunkTempPath(uploadId) {
  return path.join(CHUNK_TEMP_DIR, sanitizeUploadId(uploadId));
}

function createUploadRouter(storageRoot) {
  const router = express.Router();

  // ---------- Original single-shot upload — still used for small files ----------
  const storage = multer.diskStorage({
    destination: (req, file, cb) => {
      const relativePath = req.query.path || '';
      const resolved = resolveSafePath(storageRoot, relativePath);
      if (!resolved.ok) return cb(new Error(resolved.error));
      if (!fs.existsSync(resolved.absolutePath) || !fs.statSync(resolved.absolutePath).isDirectory()) {
        return cb(new Error('Target folder does not exist.'));
      }
      cb(null, resolved.absolutePath);
    },
    filename: (req, file, cb) => {
      const relativePath = req.query.path || '';
      const resolved = resolveSafePath(storageRoot, relativePath);
      if (!resolved.ok) return cb(new Error(resolved.error));
      const originalName = Buffer.from(file.originalname, 'latin1').toString('utf8');
      cb(null, uniqueFilename(resolved.absolutePath, originalName));
    },
  });

  const upload = multer({
    storage,
    limits: { fileSize: 20 * 1024 * 1024 * 1024 },
  });

  router.post('/', (req, res) => {
    upload.array('files')(req, res, (err) => {
      if (err) return res.status(400).json({ error: err.message });
      const saved = (req.files || []).map((f) => ({ name: f.filename, size: f.size }));
      res.json({ uploaded: saved });
    });
  });

  // ---------- Chunked upload — for large files, resilient to interruptions ----------
  // The client splits a large file into ~8MB pieces and posts them one at a
  // time. If a chunk fails (Wi-Fi blip, phone screen lock, etc.), only that
  // one chunk needs retrying — not the whole file. If the browser tab itself
  // gets closed/killed mid-transfer, re-selecting the same file later
  // resumes from wherever the server left off (see /status below).

  router.get('/status', (req, res) => {
    const uploadId = req.query.uploadId;
    if (!uploadId) return res.status(400).json({ error: 'uploadId required.' });
    const tempPath = chunkTempPath(uploadId);
    if (!fs.existsSync(tempPath)) return res.json({ receivedBytes: 0 });
    const stat = fs.statSync(tempPath);
    res.json({ receivedBytes: stat.size });
  });

  router.post(
    '/chunk',
    express.raw({ limit: '15mb', type: 'application/octet-stream' }),
    (req, res) => {
      const { uploadId, chunkIndex, totalChunks, fileName } = req.query;
      const relativePath = req.query.path || '';

      if (!uploadId || !fileName || chunkIndex === undefined || totalChunks === undefined) {
        return res.status(400).json({ error: 'Missing required chunk parameters.' });
      }
      if (!Buffer.isBuffer(req.body)) {
        return res.status(400).json({ error: 'Chunk body must be application/octet-stream.' });
      }

      const idx = parseInt(chunkIndex, 10);
      const total = parseInt(totalChunks, 10);
      const tempPath = chunkTempPath(uploadId);

      fs.appendFile(tempPath, req.body, (appendErr) => {
        if (appendErr) return res.status(500).json({ error: 'Failed to write chunk to disk.' });

        if (idx < total - 1) {
          return res.json({ done: false, receivedBytes: fs.statSync(tempPath).size });
        }

        // Final chunk — finalize into the real destination.
        const resolved = resolveSafePath(storageRoot, relativePath);
        if (!resolved.ok || !fs.existsSync(resolved.absolutePath) || !fs.statSync(resolved.absolutePath).isDirectory()) {
          fs.unlink(tempPath, () => {});
          return res.status(400).json({ error: resolved.ok ? 'Target folder does not exist.' : resolved.error });
        }

        // Never trust the client-supplied filename as a path — strip to basename.
        const safeBaseName = path.basename(String(fileName));
        const finalName = uniqueFilename(resolved.absolutePath, safeBaseName);
        const destPath = path.join(resolved.absolutePath, finalName);

        moveFile(tempPath, destPath, (moveErr) => {
          if (moveErr) return res.status(500).json({ error: 'Failed to finalize upload: ' + moveErr.message });
          res.json({ done: true, name: finalName });
        });
      });
    }
  );

  return router;
}

module.exports = createUploadRouter;
