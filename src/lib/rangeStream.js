const fs = require('fs');

/**
 * Streams a file to the response, honoring the Range header if present.
 * This is what makes video/audio playback "chunked" instead of a full
 * download: the browser's <video>/<audio> element sends Range requests
 * automatically as it plays and seeks, and we respond with just the
 * requested byte slice (206 Partial Content) instead of the whole file.
 */
function streamFile(req, res, absolutePath, mimeType, opts = {}) {
  let stat;
  try {
    stat = fs.statSync(absolutePath);
  } catch (err) {
    res.status(404).json({ error: 'File not found.' });
    return;
  }

  const fileSize = stat.size;
  const range = req.headers.range;

  if (opts.forceDownload) {
    const filename = opts.downloadName || absolutePath.split('/').pop();
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(filename)}"`);
  }

  res.setHeader('Content-Type', mimeType);
  res.setHeader('Accept-Ranges', 'bytes');

  if (!range) {
    res.setHeader('Content-Length', fileSize);
    const stream = fs.createReadStream(absolutePath);
    stream.on('error', () => res.destroy());
    stream.pipe(res);
    return;
  }

  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!match) {
    res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
    return;
  }

  let [, startStr, endStr] = match;
  let start, end;

  if (startStr === '' && endStr === '') {
    res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
    return;
  } else if (startStr === '') {
    const suffixLength = parseInt(endStr, 10);
    start = Math.max(fileSize - suffixLength, 0);
    end = fileSize - 1;
  } else {
    start = parseInt(startStr, 10);
    end = endStr === '' ? fileSize - 1 : parseInt(endStr, 10);
  }

  if (Number.isNaN(start) || Number.isNaN(end) || start > end || start < 0 || end >= fileSize) {
    res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
    return;
  }

  const chunkSize = end - start + 1;

  res.status(206);
  res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
  res.setHeader('Content-Length', chunkSize);

  const stream = fs.createReadStream(absolutePath, { start, end });
  stream.on('error', () => res.destroy());
  stream.pipe(res);
}

module.exports = { streamFile };
