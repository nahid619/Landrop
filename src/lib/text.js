const fs = require('fs');

/** Reads only the first part of a file, so a huge log does not fill the memory. */
async function readStart(file, limit) {
  const f = await fs.promises.open(file, 'r');
  try {
    const { size } = await f.stat();
    const buffer = Buffer.alloc(Math.min(size, limit));
    let at = 0;
    while (at < buffer.length) {
      const { bytesRead } = await f.read(buffer, at, buffer.length - at, at);
      if (!bytesRead) break;
      at += bytesRead;
    }
    return { buffer: buffer.subarray(0, at), cut: size > limit };
  } finally { await f.close(); }
}

/** Bytes to text. With sure=false (unknown file type) it gives null when this is not a text file. */
function decode(buffer, { sure = true, cut = false } = {}) {
  if (buffer[0] === 0xff && buffer[1] === 0xfe) return new TextDecoder('utf-16le').decode(buffer);
  if (buffer[0] === 0xfe && buffer[1] === 0xff) return new TextDecoder('utf-16be').decode(buffer);
  if (!sure && buffer.includes(0)) return null;
  // stream: a letter that is cut in half at the end is not an error
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buffer, { stream: cut }); } catch { /* another encoding */ }
  return sure ? new TextDecoder('windows-1252').decode(buffer) : null;
}

/** CSV and TSV with quotes. Finds out itself whether the columns are split by , ; tab or |. */
function parseTable(text, maxRows, tab = false) {
  const first = text.slice(0, 5000).replace(/"[^"]*"/g, '').split(/\r?\n/).find((l) => l.trim()) || '';
  const count = (c) => first.split(c).length;
  const split = tab ? '\t' : [',', ';', '\t', '|'].reduce((a, b) => (count(b) > count(a) ? b : a));
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  for (; i < text.length && rows.length < maxRows; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += '"'; i += 1; } else quoted = false;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === split) { row.push(cell); cell = ''; } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell); cell = '';
      if (row.length > 1 || row[0]) rows.push(row);
      row = [];
    } else cell += c;
  }
  if (rows.length < maxRows && (cell || row.length)) { row.push(cell); rows.push(row); }
  return { rows, more: i < text.length && !!text.slice(i, i + 100).trim() };
}

module.exports = { readStart, decode, parseTable };
