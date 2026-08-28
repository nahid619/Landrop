require('dotenv').config();

const express = require('express');
const path = require('path');
const fs = require('fs');
const os = require('os');
const QRCode = require('qrcode');

const createFilesRouter = require('./src/routes/files');
const createPreviewRouter = require('./src/routes/preview');
const createStreamRouter = require('./src/routes/stream');
const createUploadRouter = require('./src/routes/upload');
const { errorHandler } = require('./src/middleware/errorHandler');

const PORT = parseInt(process.env.PORT, 10) || 3000;
const STORAGE_ROOT = path.resolve(process.env.STORAGE_ROOT || './storage');

if (!fs.existsSync(STORAGE_ROOT)) {
  fs.mkdirSync(STORAGE_ROOT, { recursive: true });
  console.log(`Created storage folder at ${STORAGE_ROOT}`);
}

const app = express();

app.use(express.static(path.join(__dirname, 'public')));

app.use('/api/files', createFilesRouter(STORAGE_ROOT));
app.use('/api/preview', createPreviewRouter(STORAGE_ROOT));
app.use('/api', createStreamRouter(STORAGE_ROOT)); // /api/stream, /api/download
app.use('/api/upload', createUploadRouter(STORAGE_ROOT));

app.get('/api/server-info', async (req, res) => {
  const lanUrl = getLanUrl(PORT);
  const hostnameUrl = `http://${os.hostname()}.local:${PORT}`;
  try {
    const qrDataUrl = await QRCode.toDataURL(lanUrl, { margin: 1, width: 320 });
    res.json({ lanUrl, hostnameUrl, qrDataUrl });
  } catch (err) {
    res.json({ lanUrl, hostnameUrl, qrDataUrl: null });
  }
});

app.use(errorHandler);

function getLanUrl(port) {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return `http://${iface.address}:${port}`;
      }
    }
  }
  return `http://localhost:${port}`;
}

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log('\n  LANDrop is running.\n');
  console.log(`  On this machine:  http://localhost:${PORT}`);
  console.log(`  On your Wi-Fi:    ${getLanUrl(PORT)}`);
  console.log(`  Storage folder:   ${STORAGE_ROOT}\n`);
  console.log('  Open the Wi-Fi URL on any other device on the same network to connect.\n');
});

// Large-file uploads/downloads are now chunked (see src/routes/upload.js),
// so individual requests should stay short — but these are relaxed anyway
// as cheap insurance against Node closing a connection mid-transfer on a
// slow Wi-Fi link. 0 disables Node's request/socket timeout entirely.
server.timeout = 0;
server.keepAliveTimeout = 120000; // 2 minutes between requests on a kept-alive connection
server.headersTimeout = 125000; // must be greater than keepAliveTimeout
