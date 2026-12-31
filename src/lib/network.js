const dgram = require('dgram');
const os = require('os');

// Virtual network cards of other programs. A phone cannot reach them.
const VIRTUAL = /vethernet|virtualbox|vmware|vmnet|vboxnet|hyper-v|wsl|docker|^br-|^veth|^virbr|tailscale|zerotier|^zt|^utun|^tun|^tap|hamachi|vpn|loopback|bluetooth|^awdl|^llw/i;
const VIRTUAL_CARD = /^(0a:00:27|08:00:27|00:50:56|00:0c:29|00:05:69|00:15:5d|02:42)/i;

function score(name, info, routed) {
  let n = 0;
  if (VIRTUAL.test(name) || VIRTUAL_CARD.test(info.mac || '')) n -= 100;
  if (info.address.startsWith('169.254.')) n -= 200; // no real network
  if (info.address === routed) n += 50;
  if (/wi-?fi|wlan|wlp|wireless|^en0$/i.test(name)) n += 20;
  if (/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(info.address)) n += 10;
  return n;
}

/** Best address first. */
function sortAddresses(interfaces, routed) {
  return Object.entries(interfaces)
    .flatMap(([name, list]) => (list || []).filter((i) => (i.family === 'IPv4' || i.family === 4) && !i.internal).map((i) => ({ name, address: i.address, score: score(name, i, routed) })))
    .sort((a, b) => b.score - a.score);
}

/** Asks the system which card it would use to go out. Nothing is sent. */
function routedAddress() {
  return new Promise((resolve) => {
    const s = dgram.createSocket('udp4');
    const done = (v) => { try { s.close(); } catch { /* already closed */ } resolve(v); };
    s.on('error', () => done(null));
    try { s.connect(53, '192.0.2.1', () => { let a = null; try { a = s.address().address; } catch { /* no route */ } done(a); }); } catch { done(null); }
  });
}

const addresses = async () => sortAddresses(os.networkInterfaces(), await routedAddress());
const bestAddress = async () => (await addresses())[0]?.address || null;

module.exports = { addresses, bestAddress, sortAddresses };
