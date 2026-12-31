const express = require('express');
const os = require('os');
const path = require('path');
const QRCode = require('qrcode');
const { run } = require('../middleware/errorHandler');
const { isHost } = require('../middleware/guard');
const { addresses } = require('../lib/network');

module.exports = function createStateRouter(share) {
  const router = express.Router();

  router.get('/state', (req, res) => {
    const folder = share.folder();
    const host = isHost(req);
    res.json({
      ready: !!folder,
      share: share.id(),
      name: folder ? path.basename(folder) || folder : null,
      isHost: host,
      // The full path is only for the computer that owns it.
      ...(host ? { folder, chosen: share.chosen(), missing: share.missing() } : {}),
    });
  });

  router.get('/server-info', run(async (req, res) => {
    const port = req.app.locals.port || req.socket.localPort;
    const list = (await addresses()).slice(0, 4);
    const links = await Promise.all(list.map(async (a) => {
      const url = `http://${a.address}:${port}`;
      return { url, network: a.name, qrDataUrl: await QRCode.toDataURL(url, { margin: 1, width: 320 }).catch(() => null) };
    }));
    res.json({ links, hostnameUrl: `http://${os.hostname().replace(/\.local$/i, '')}.local:${port}` });
  }));

  return router;
};
