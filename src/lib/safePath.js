const fs = require('fs');
const path = require('path');
const { fail } = require('../middleware/errorHandler');

// Files that the system makes for itself. Nobody wants to see them.
const SYSTEM = new Set(['$recycle.bin', 'system volume information', 'thumbs.db', 'desktop.ini', 'found.000']);
const isHidden = (name) => name.startsWith('.') || SYSTEM.has(name.toLowerCase());

/** Turns a path from the browser into a real path. It can never leave the shared folder, and hidden files stay hidden. */
function safePath(root, relative = '') {
  if (typeof relative !== 'string' || relative.includes('\0') || relative.length > 4000) throw fail(400, 'This path is not valid.');
  if (process.platform === 'win32' && relative.includes(':')) throw fail(400, 'This path is not valid.');
  const base = path.resolve(root);
  const full = path.resolve(base, `.${path.sep}${relative}`);
  const inside = path.relative(base, full); // checked again after resolving: never trust only the text
  if (inside === '..' || inside.startsWith(`..${path.sep}`) || path.isAbsolute(inside)) throw fail(400, 'This path is outside the shared folder.');
  if (inside && inside.split(path.sep).some(isHidden)) throw fail(404, 'File or folder not found.');
  return full;
}

/** The shared folder, or a clear message when there is none yet. */
function rootOf(share) {
  const root = share.folder();
  if (!root) throw fail(409, 'No folder is shared yet. Choose one on the computer that runs LANDrop.', { noFolder: true });
  return root;
}

async function existing(share, relative) {
  const full = safePath(rootOf(share), relative);
  try { return { full, stat: await fs.promises.stat(full) }; } catch { throw fail(404, 'File or folder not found.'); }
}

async function existingFile(share, relative) {
  const found = await existing(share, relative);
  if (!found.stat.isFile()) throw fail(400, 'This is not a file.');
  return found;
}

module.exports = { safePath, rootOf, existing, existingFile, isHidden };
