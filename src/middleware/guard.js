const net = require('net');
const os = require('os');
const { fail } = require('./errorHandler');

/** The name in the address bar, without the port. */
function hostName(host) {
  return String(host || '').toLowerCase().replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
}

/** A website on the internet could point its own name to your computer and read your files. Names that cannot come from the internet are fine. */
function knownHost(req, res, next) {
  const name = hostName(req.headers.host);
  const extra = (process.env.ALLOWED_HOSTS || '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean);
  const ok = net.isIP(name) || (name && !name.includes('.')) || /\.(local|lan|home|internal|localhost|home\.arpa)$/.test(name) || name === os.hostname().toLowerCase() || extra.includes(name);
  next(ok ? undefined : fail(403, 'This address is not allowed. Use the address that LANDrop shows, or add the name to ALLOWED_HOSTS in the .env file.'));
}

/** Only LANDrop's own pages may change something. Another website in the same browser may not. */
function onlyOwnPages(req, res, next) {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  const { origin, host } = req.headers;
  let same = !origin; // no browser, for example curl
  if (origin) { try { same = new URL(origin).host === String(host).toLowerCase(); } catch { same = false; } }
  if (['cross-site', 'same-site'].includes(req.headers['sec-fetch-site'])) same = false;
  next(same ? undefined : fail(403, 'This request did not come from LANDrop.'));
}

/** Is this the computer that runs LANDrop? Then the request comes from one of its own addresses. */
function isHost(req) {
  if (req.headers['x-forwarded-for'] || req.headers.forwarded) return false; // came through another server
  const from = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '').replace(/%.*$/, '');
  if (from === '::1' || from.startsWith('127.')) return true;
  return Object.values(os.networkInterfaces()).flat().some((a) => a && a.address.replace(/%.*$/, '') === from);
}

function onlyHost(req, res, next) {
  next(isHost(req) ? undefined : fail(403, 'Only the computer that runs LANDrop can choose the folder.'));
}

module.exports = { knownHost, onlyOwnPages, onlyHost, isHost };
