const fs = require('fs');
const zlib = require('zlib');

/** Reads the list of files at the end of a ZIP. The ZIP itself is not unpacked, so also a 20 GB file opens at once. */
async function openZip(file) {
  const f = await fs.promises.open(file, 'r');
  try {
    const { size } = await f.stat();
    const read = async (from, length) => {
      if (from < 0 || length < 0 || from + length > size) throw new Error('broken zip');
      const b = Buffer.alloc(length);
      let at = 0;
      while (at < length) { const { bytesRead } = await f.read(b, at, length - at, from + at); if (!bytesRead) throw new Error('broken zip'); at += bytesRead; }
      return b;
    };
    const tail = Math.min(size, 65557);
    const end = await read(size - tail, tail);
    const at = end.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
    if (at < 0 || at + 22 > end.length) throw new Error('not a zip');
    let count = end.readUInt16LE(at + 10);
    let length = end.readUInt32LE(at + 12);
    let start = end.readUInt32LE(at + 16);
    if ((count === 0xffff || length === 0xffffffff || start === 0xffffffff) && at >= 20 && end.readUInt32LE(at - 20) === 0x07064b50) { // very big ZIP
      const big = await read(Number(end.readBigUInt64LE(at - 12)), 56);
      count = Number(big.readBigUInt64LE(32)); length = Number(big.readBigUInt64LE(40)); start = Number(big.readBigUInt64LE(48));
    }
    if (length > 64 * 1024 * 1024) throw new Error('list too long');
    const list = await read(start, length);
    const entries = [];
    for (let p = 0; entries.length < count && p + 46 <= list.length && list.readUInt32LE(p) === 0x02014b50;) {
      const flags = list.readUInt16LE(p + 8);
      const nameLength = list.readUInt16LE(p + 28);
      const extraLength = list.readUInt16LE(p + 30);
      const raw = list.subarray(p + 46, p + 46 + nameLength);
      let name;
      try { name = new TextDecoder('utf-8', { fatal: true }).decode(raw); } catch { name = raw.toString('latin1'); }
      const e = { name, method: list.readUInt16LE(p + 10), packed: list.readUInt32LE(p + 20), size: list.readUInt32LE(p + 24), offset: list.readUInt32LE(p + 42), locked: !!(flags & 1) };
      for (let x = p + 46 + nameLength, stop = x + extraLength; x + 4 <= stop && x + 4 <= list.length;) { // sizes of files over 4 GB
        const id = list.readUInt16LE(x);
        const n = list.readUInt16LE(x + 2);
        if (id === 1) {
          let q = x + 4;
          for (const key of ['size', 'packed', 'offset']) if (e[key] === 0xffffffff && q + 8 <= x + 4 + n) { e[key] = Number(list.readBigUInt64LE(q)); q += 8; }
        }
        x += 4 + n;
      }
      entries.push(e);
      p += 46 + nameLength + extraLength + list.readUInt16LE(p + 32);
    }
    return { entries, count };
  } finally { await f.close(); }
}

/** Unpacks one entry, but never more than `limit` bytes. */
async function readEntry(file, entry, limit) {
  if (entry.locked || ![0, 8].includes(entry.method)) throw new Error('cannot unpack');
  const f = await fs.promises.open(file, 'r');
  let start;
  try {
    const head = Buffer.alloc(30);
    await f.read(head, 0, 30, entry.offset);
    if (head.readUInt32LE(0) !== 0x04034b50) throw new Error('broken zip');
    start = entry.offset + 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
  } finally { await f.close(); }
  if (!entry.packed) return Buffer.alloc(0);
  const input = fs.createReadStream(file, { start, end: start + entry.packed - 1 });
  const source = entry.method === 8 ? input.pipe(zlib.createInflateRaw()) : input;
  const parts = [];
  let total = 0;
  try {
    await new Promise((resolve, reject) => {
      input.on('error', reject);
      source.on('error', reject);
      source.on('end', resolve);
      source.on('data', (d) => { parts.push(d); total += d.length; if (total >= limit) resolve(); });
    });
  } finally { input.destroy(); source.destroy(); }
  return Buffer.concat(parts).subarray(0, limit);
}

module.exports = { openZip, readEntry };
