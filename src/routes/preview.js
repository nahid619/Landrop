const express = require('express');
const path = require('path');
const { run } = require('../middleware/errorHandler');
const { existingFile } = require('../lib/safePath');
const { categoryFor, languageFor, noPreviewReason } = require('../lib/fileTypes');
const { markdownToHtml, docxToHtml } = require('../lib/renderers');
const { readStart, decode, parseTable } = require('../lib/text');
const { readSheets } = require('../lib/sheet');
const { openZip } = require('../lib/zip');

const MB = 1024 * 1024;
const MAX_TEXT = 2 * MB;
const MAX_ROWS = 1000;
const MAX_ZIP = 2000;

const pageUrl = (relative) => `/api/page/${relative.split(/[\\/]/).filter(Boolean).map(encodeURIComponent).join('/')}`;

async function build(category, full, relative, size) {
  const url = `/api/stream?path=${encodeURIComponent(relative)}`;
  const text = async (sure = true) => {
    const { buffer, cut } = await readStart(full, MAX_TEXT);
    return { content: decode(buffer, { sure, cut }), cut };
  };
  const none = (reason) => ({ type: 'none', reason });

  switch (category) {
    case 'image': case 'video': case 'audio': case 'pdf':
      return { type: category, url };
    case 'html':
      return { type: 'html', url: pageUrl(relative), source: await text(), language: 'xml' };
    case 'markdown': {
      const t = await text();
      return { type: 'document', html: markdownToHtml(t.content), cut: t.cut, source: t, language: 'markdown', folder: pageUrl(path.posix.dirname(relative.replace(/\\/g, '/')).replace(/^\.$/, '')) };
    }
    case 'jsx': {
      const t = await text();
      return t.cut ? { type: 'code', ...t, language: languageFor(relative) } : { type: 'jsx', source: t, typescript: /\.tsx$/i.test(relative), language: languageFor(relative) };
    }
    case 'code':
      return { type: 'code', ...(await text()), language: languageFor(relative) };
    case 'table': {
      const t = await text();
      const table = parseTable(t.content, MAX_ROWS, /\.tsv$/i.test(relative));
      return { type: 'tables', sheets: [{ name: 'Table', ...table, more: table.more || t.cut }], source: t, language: 'plaintext' };
    }
    case 'sheet':
      if (size > 100 * MB) return none('This spreadsheet is too big to show here. Download it to open it.');
      try { return { type: 'tables', sheets: await readSheets(full, MAX_ROWS) }; } catch { return none('This spreadsheet could not be read. It may be damaged or have a password. Download it to open it in Excel.'); }
    case 'docx':
      if (size > 50 * MB) return none('This document is too big to show here. Download it to open it.');
      try { return { type: 'document', paper: true, html: await docxToHtml(full) }; } catch { return none('This document could not be read. It may be damaged or have a password. Download it to open it in Word.'); }
    case 'zip':
      try {
        const { entries, count } = await openZip(full);
        const files = entries.filter((e) => !e.name.endsWith('/'));
        return { type: 'zip', files: files.slice(0, MAX_ZIP).map((e) => ({ name: e.name, size: e.size })), total: count > entries.length ? count : files.length, bytes: files.reduce((n, e) => n + e.size, 0) };
      } catch { return none('This ZIP file could not be read. It may be damaged or not finished.'); }
    default: {
      const reason = noPreviewReason(relative);
      if (reason) return none(reason);
      const t = await text(false); // unknown ending: show it when it is text
      return t.content === null ? none('Browsers cannot show this kind of file. Download it to open it.') : { type: 'code', ...t, language: 'plaintext' };
    }
  }
}

module.exports = function createPreviewRouter(share) {
  const router = express.Router();
  router.get('/', run(async (req, res) => {
    const relative = req.query.path || '';
    const { full, stat } = await existingFile(share, relative);
    res.json({ name: path.basename(full), size: stat.size, modifiedAt: stat.mtime, ...(await build(categoryFor(relative), full, relative, stat.size)) });
  }));
  return router;
};
