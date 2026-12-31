const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

/** Which folder is shared. It can change while LANDrop runs. */
function createShare({ configFile, envFolder }) {
  let folder = null;
  let chosen = false; // true: picked in LANDrop. false: it only comes from the .env file

  const isFolder = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
  const saved = () => { try { return JSON.parse(fs.readFileSync(configFile, 'utf8')).folder || null; } catch { return null; } };

  const last = saved();
  if (last && isFolder(last)) { folder = path.resolve(last); chosen = true; } else if (envFolder) {
    try { fs.mkdirSync(envFolder, { recursive: true }); } catch { /* checked below */ }
    if (isFolder(envFolder)) folder = envFolder;
  }

  return {
    /** null when there is no folder, or when it is gone (for example a USB drive that was taken out). */
    folder: () => (folder && isFolder(folder) ? folder : null),
    chosen: () => chosen,
    missing: () => (folder && !isFolder(folder) ? folder : !folder ? last : null),
    /** Changes with the folder, so an upload never lands in another folder by mistake. */
    id: () => (folder ? crypto.createHash('sha256').update(folder).digest('hex').slice(0, 12) : ''),
    set(next) {
      folder = path.resolve(next);
      chosen = true;
      const tmp = `${configFile}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ folder }, null, 2));
      fs.renameSync(tmp, configFile);
    },
  };
}

module.exports = { createShare };
