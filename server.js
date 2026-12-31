const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env'), quiet: true });

const { spawn } = require('child_process');
const { createApp } = require('./src/app');
const { createShare } = require('./src/lib/share');
const { bestAddress } = require('./src/lib/network');

const wantedPort = parseInt(process.env.PORT, 10);
const firstPort = wantedPort || 3000;
const share = createShare({
  configFile: path.join(__dirname, 'landrop.config.json'),
  envFolder: process.env.STORAGE_ROOT ? path.resolve(__dirname, process.env.STORAGE_ROOT) : null,
});
const app = createApp({ share, storageFolder: path.join(__dirname, 'storage') });

function openBrowser(url) {
  if (process.argv.includes('--no-open') || process.env.OPEN_BROWSER === '0') return;
  if (process.platform === 'linux' && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) return;
  const [cmd, args] = process.platform === 'win32' ? ['explorer.exe', [url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try {
    const child = spawn(cmd, args, { stdio: 'ignore', detached: true });
    child.on('error', () => {}); // no browser: the address is printed anyway
    child.unref();
  } catch { /* same */ }
}

function listen(port) {
  const server = app.listen(port, '0.0.0.0');
  server.on('listening', async () => {
    app.locals.port = port;
    const url = `http://localhost:${port}`;
    const lan = await bestAddress();
    console.log('\n  LANDrop is running.\n');
    console.log(`  On this computer:  ${url}`);
    console.log(`  On your Wi-Fi:     ${lan ? `http://${lan}:${port}` : 'no network found'}`);
    console.log(`  Shared folder:     ${share.folder() || 'not chosen yet, open LANDrop on this computer'}\n`);
    console.log('  Anybody on the same Wi-Fi can open the shared folder. Press Ctrl + C to stop.\n');
    openBrowser(url);
  });
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE' && !wantedPort && port < firstPort + 20) return listen(port + 1);
    if (err.code === 'EADDRINUSE') console.error(`\n  Port ${port} is already in use. Close the other program, or set another PORT in the .env file.\n`);
    else console.error(`\n  LANDrop could not start: ${err.message}\n`);
    process.exit(1);
  });
  // A big file on slow Wi-Fi can take long. Node must not cut the connection.
  server.requestTimeout = 0;
  server.timeout = 0;
  server.keepAliveTimeout = 120000;
  server.headersTimeout = 125000;
}
listen(firstPort);
