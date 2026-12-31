const path = require('path');
const { openZip, readEntry } = require('./zip');

const MB = 1024 * 1024;
const MAX_COLUMNS = 100;

// Number formats that Excel knows by a number instead of by text.
const BUILT_IN = { 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 37: '#,##0', 38: '#,##0', 39: '#,##0.00', 40: '#,##0.00', 44: '#,##0.00' };
for (const n of [14, 15, 16, 17]) BUILT_IN[n] = 'yyyy-mm-dd';
for (const n of [18, 19, 20, 21, 45, 46, 47]) BUILT_IN[n] = 'hh:mm';
BUILT_IN[22] = 'yyyy-mm-dd hh:mm';

const text = (s) => s.replace(/&(#x?[\da-f]+|amp|lt|gt|quot|apos);/gi, (all, e) => {
  if (e[0] !== '#') return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[e.toLowerCase()];
  const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return code <= 0x10ffff ? String.fromCodePoint(code) : '';
}).replace(/_x([0-9A-F]{4})_/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
const attribute = (tag, name) => { const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag); return m ? text(m[1]) : null; };
const plain = (xml) => xml.toString('utf8').replace(/<(\/?)[A-Za-z]\w*:/g, '<$1'); // some programs write <x:row> instead of <row>
const strings = (xml) => [...xml.replace(/<rPh[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => text(m[1])).join('');

function column(ref) {
  let n = 0;
  for (const c of ref) { const v = c.charCodeAt(0) - 64; if (v < 1 || v > 26) break; n = n * 26 + v; }
  return n - 1;
}

/** Shows a number the way Excel does: dates, percent, decimals. */
function showNumber(value, format, from1904) {
  const n = Number(value);
  if (!Number.isFinite(n)) return value;
  const f = (format || '').split(';')[0].replace(/\[[^\]]*\]/g, '').replace(/"[^"]*"|\\./g, '');
  if (/[ymdhs]/i.test(f) && !/general/i.test(f) && n >= 0 && n < 2958466) {
    const days = from1904 ? n + 1462 : n;
    const d = new Date(Math.round((days - (days < 60 ? 25568 : 25569)) * 86400) * 1000).toISOString();
    const hasTime = /[hs]/i.test(f);
    if (!/[yd]/i.test(f) && hasTime && n < 1) return d.slice(11, 16);
    return hasTime ? `${d.slice(0, 10)} ${d.slice(11, 16)}` : d.slice(0, 10);
  }
  const percent = f.includes('%');
  const x = percent ? n * 100 : n;
  const decimals = /[0#]\.(0+)/.exec(f);
  const fixed = decimals ? decimals[1].length : /0/.test(f) ? 0 : null;
  const thousands = /#,#*0/.test(f);
  // Without a format: hide the tiny errors of computer numbers (0.1 + 0.2).
  const out = fixed === null ? String(Number(x.toPrecision(15))) : x.toLocaleString('en-US', { minimumFractionDigits: fixed, maximumFractionDigits: fixed, useGrouping: thousands });
  return percent ? `${out}%` : out;
}

/** Excel file to simple rows. Shows values only, not colours or charts. */
async function readSheets(file, maxRows) {
  const { entries } = await openZip(file);
  const byName = new Map(entries.map((e) => [e.name.replace(/^\//, ''), e]));
  const part = async (name, limit) => (byName.has(name) ? plain(await readEntry(file, byName.get(name), limit)) : '');

  const book = await part('xl/workbook.xml', 5 * MB);
  if (!book) throw new Error('not a spreadsheet');
  const from1904 = /<workbookPr[^>]*date1904="(1|true)"/.test(book);
  const targets = {};
  for (const [tag] of (await part('xl/_rels/workbook.xml.rels', 5 * MB)).matchAll(/<Relationship\s[^>]*>/g)) targets[attribute(tag, 'Id')] = attribute(tag, 'Target');

  const styles = await part('xl/styles.xml', 20 * MB);
  const formats = { ...BUILT_IN };
  for (const [tag] of styles.matchAll(/<numFmt\s[^>]*>/g)) formats[attribute(tag, 'numFmtId')] = attribute(tag, 'formatCode');
  const cellFormats = [...(/<cellXfs[\s\S]*?<\/cellXfs>/.exec(styles)?.[0] || '').matchAll(/<xf\s[^>]*>/g)].map(([tag]) => formats[attribute(tag, 'numFmtId')]);
  const shared = [...(await part('xl/sharedStrings.xml', 60 * MB)).matchAll(/<si(?:\s[^>]*)?(?:\/>|>([\s\S]*?)<\/si>)/g)].map((m) => strings(m[1] || ''));

  const sheets = [];
  for (const [tag] of book.matchAll(/<sheet\s[^>]*>/g)) {
    if (/state="(hidden|veryHidden)"/.test(tag)) continue;
    const target = targets[attribute(tag, 'r:id') || attribute(tag, '\\w+:id')] || '';
    const name = target.startsWith('/') ? target.slice(1) : path.posix.normalize(`xl/${target}`);
    if (!byName.has(name) || !name.includes('worksheets/')) continue; // a page with only a chart
    const xml = await part(name, 20 * MB);
    const rows = [];
    let more = false;
    let blank = 0;
    for (const m of xml.matchAll(/<row(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const at = Number(attribute(m[1] || '', 'r')) || rows.length + 1;
      if (at > maxRows) { more = true; break; }
      while (rows.length < at - 1) rows.push([]);
      const row = [];
      for (const c of (m[2] || '').matchAll(/<c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = attribute(c[1] || '', 'r');
        const col = ref ? column(ref) : row.length;
        if (col >= MAX_COLUMNS) break;
        while (row.length < col) row.push('');
        const type = attribute(c[1] || '', 't');
        const value = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(c[2] || '')?.[1];
        let out = '';
        if (type === 's') out = shared[Number(value)] ?? '';
        else if (type === 'inlineStr') out = strings(c[2] || '');
        else if (!value) out = ''; // also a formula that was never calculated
        else if (type === 'b') out = value === '1' ? 'TRUE' : 'FALSE';
        else if (type === 'str' || type === 'e') out = text(value);
        else if (type === 'd') out = value.replace('T', ' ').slice(0, 16);
        else out = showNumber(value, cellFormats[Number(attribute(c[1] || '', 's') || 0)], from1904);
        row.push(out);
      }
      while (row.length && row[row.length - 1] === '') row.pop();
      rows.push(row);
      blank = row.length ? 0 : blank + 1;
    }
    if (blank) rows.length -= blank; // formatted but empty rows at the end
    sheets.push({ name: attribute(tag, 'name') || 'Sheet', rows, more: more || xml.length >= 20 * MB - 4 });
  }
  return sheets;
}

module.exports = { readSheets, showNumber };
