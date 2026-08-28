const path = require('path');
const fs = require('fs');

/**
 * Resolves a user-supplied relative path against the storage root and
 * guarantees the result cannot escape that root (blocks "../../etc/passwd"
 * style traversal, absolute-path injection, and null-byte tricks).
 *
 * @param {string} storageRoot - absolute path to the configured storage folder
 * @param {string} relativePath - untrusted path from a query/body param (may be '', '/', 'sub/dir', etc.)
 * @returns {{ ok: true, absolutePath: string } | { ok: false, error: string }}
 */
function resolveSafePath(storageRoot, relativePath = '') {
  if (typeof relativePath !== 'string') {
    return { ok: false, error: 'Path must be a string.' };
  }

  // Reject null bytes outright — classic filesystem-level injection trick.
  if (relativePath.includes('\0')) {
    return { ok: false, error: 'Invalid path.' };
  }

  const root = path.resolve(storageRoot);

  // path.normalize + path.join collapse "..", but we still verify the
  // final resolved path is inside root as a second, independent check —
  // never trust string manipulation alone for a security boundary.
  const candidate = path.resolve(root, `.${path.sep}${relativePath}`);

  const rootWithSep = root.endsWith(path.sep) ? root : root + path.sep;
  const isInsideRoot = candidate === root || candidate.startsWith(rootWithSep);

  if (!isInsideRoot) {
    return { ok: false, error: 'Path resolves outside the storage root.' };
  }

  return { ok: true, absolutePath: candidate };
}

/**
 * Same as resolveSafePath, but also confirms the path exists on disk.
 * Returns a stat object alongside the resolved path for convenience.
 */
function resolveExistingSafePath(storageRoot, relativePath = '') {
  const result = resolveSafePath(storageRoot, relativePath);
  if (!result.ok) return result;

  try {
    const stat = fs.statSync(result.absolutePath);
    return { ok: true, absolutePath: result.absolutePath, stat };
  } catch (err) {
    return { ok: false, error: 'File or folder not found.', notFound: true };
  }
}

module.exports = { resolveSafePath, resolveExistingSafePath };
