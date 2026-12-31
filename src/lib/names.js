const fs = require('fs');
const path = require('path');

const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

/** Makes a file name from another device safe for this computer. Bangla and every other language stay as they are. */
function cleanName(name, platform = process.platform) {
  let n = String(name).normalize('NFC').split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').trim();
  if (platform === 'win32') {
    n = n.replace(/[<>:"|?*]/g, '_').replace(/[. ]+$/, '');
    const dot = n.indexOf('.');
    if (RESERVED.test(dot > 0 ? n.slice(0, dot) : n)) n = `_${n}`;
  }
  if (!n || /^\.+$/.test(n)) n = 'file';
  if (n.startsWith('.')) n = `_${n}`; // hidden files are not shown, so it would look lost
  // Most disks allow 255 bytes. Keep the ending, and some room for " (12)".
  const ext = path.extname(n).slice(0, 40);
  let base = n.slice(0, n.length - path.extname(n).length);
  while (Buffer.byteLength(base + ext) > 240) base = [...base].slice(0, -1).join('');
  return base + ext;
}

/** Moves a finished upload to its place. "photo.jpg" becomes "photo (1).jpg" when the name is taken. Never overwrites, also not when two devices finish together. */
async function moveIn(from, folder, name) {
  const ext = path.extname(name);
  const base = path.basename(name, ext);
  for (let n = 0; ; n += 1) {
    const final = n ? `${base} (${n})${ext}` : name;
    const to = path.join(folder, final);
    try { await (await fs.promises.open(to, 'wx')).close(); } catch (err) { if (err.code === 'EEXIST') continue; throw err; } // takes the name first
    try { await fs.promises.rename(from, to); } catch (err) { await fs.promises.rm(to, { force: true }); throw err; }
    return final;
  }
}

/** Header for downloads that keeps names in every language. */
function attachment(name) {
  const plain = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  const full = encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${plain}"; filename*=UTF-8''${full}`;
}

module.exports = { cleanName, moveIn, attachment };
