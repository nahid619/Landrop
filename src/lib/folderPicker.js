const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const TITLE = 'Choose the folder to share with LANDrop';
// The invisible window in front keeps the folder window from opening behind the browser.
const WINDOWS = [
  '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
  'Add-Type -AssemblyName System.Windows.Forms',
  '[System.Windows.Forms.Application]::EnableVisualStyles()',
  '$f = New-Object System.Windows.Forms.Form',
  '$f.TopMost = $true; $f.ShowInTaskbar = $false; $f.Opacity = 0; $f.StartPosition = 1; $f.Show(); $f.Activate()',
  '$d = New-Object System.Windows.Forms.FolderBrowserDialog',
  `$d.Description = '${TITLE}'; $d.ShowNewFolderButton = $true`,
  "if ($d.ShowDialog($f) -eq 'OK') { [Console]::Out.Write($d.SelectedPath) }",
  '$f.Close()',
].join('; ');

function command() {
  if (process.platform === 'win32') return ['powershell.exe', ['-NoProfile', '-STA', '-Command', WINDOWS]];
  if (process.platform === 'darwin') return ['osascript', ['-e', 'activate', '-e', `POSIX path of (choose folder with prompt "${TITLE}")`]];
  if (!process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) return null;
  const has = (name) => (process.env.PATH || '').split(':').some((d) => d && fs.existsSync(path.join(d, name)));
  if (has('zenity')) return ['zenity', ['--file-selection', '--directory', `--title=${TITLE}`]];
  if (has('kdialog')) return ['kdialog', ['--title', TITLE, '--getexistingdirectory', os.homedir()]];
  return null;
}

/** Opens the normal folder window of this computer. Gives the path, or null when it was closed. */
function pickFolder() {
  const cmd = command();
  if (!cmd) return Promise.reject(new Error('no folder window'));
  return new Promise((resolve, reject) => {
    execFile(cmd[0], cmd[1], { windowsHide: true, encoding: 'utf8', timeout: 10 * 60 * 1000 }, (err, stdout, stderr) => {
      const picked = String(stdout || '').replace(/^\ufeff/, '').replace(/[\r\n]+$/, '');
      if (picked) return resolve(picked);
      // Closing the window ends with code 1 on Mac and Linux. Everything else is a real problem.
      if (!err || (err.code === 1 && process.platform !== 'win32' && !/cannot open display|not allowed/i.test(stderr))) return resolve(null);
      reject(err);
    });
  });
}
pickFolder.available = () => !!command();

const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };

/** Good places to start in the folder list of the page. */
function places(storageFolder) {
  const home = os.homedir();
  const list = ['Desktop', 'Documents', 'Downloads', 'Pictures', 'Videos', 'Movies', 'Music'].map((n) => ({ name: n, path: path.join(home, n) }));
  list.unshift({ name: 'Home', path: home });
  if (storageFolder) list.push({ name: 'LANDrop storage', path: storageFolder });
  if (process.platform === 'win32') for (const l of 'CDEFGHIJKLMNOPQRSTUVWXYZ') list.push({ name: `${l}:`, path: `${l}:\\` });
  else for (const p of ['/Volumes', '/media', '/mnt']) list.push({ name: p, path: p });
  return list.filter((x) => isDir(x.path));
}

/** Sharing one of these gives everybody on the Wi-Fi much more than you want. */
function warningFor(folder) {
  const f = path.resolve(folder);
  const same = (a) => (process.platform === 'win32' ? path.resolve(a).toLowerCase() === f.toLowerCase() : path.resolve(a) === f);
  if (path.dirname(f) === f) return 'This is a whole drive. Everybody on your Wi-Fi could open everything on it.';
  if (same(os.homedir()) || same(path.dirname(os.homedir()))) return 'This is your whole user folder. It has private files, such as saved logins and settings of programs.';
  const system = process.platform === 'win32' ? [process.env.SystemRoot || 'C:\\Windows', process.env.ProgramFiles || 'C:\\Program Files', process.env.ProgramData || 'C:\\ProgramData'] : ['/etc', '/usr', '/var', '/bin', '/System', '/Library'];
  if (system.some(same)) return 'This folder belongs to the system of this computer.';
  return null;
}

module.exports = { pickFolder, places, warningFor };
