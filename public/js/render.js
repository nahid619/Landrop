// Shows one file. Used by the side panel (pictures, videos) and by the preview page (everything).

const HIGHLIGHT_LIMIT = 200 * 1024; // colours in a bigger file would freeze the page

function message(text, path, icon = '?') {
  return el('div', { class: 'state' },
    el('div', { class: 'glyph', 'aria-hidden': 'true' }, icon),
    el('p', {}, text),
    path ? el('a', { class: 'btn btn-primary', href: downloadLink(path), download: '' }, 'Download') : null);
}

const cutNote = (text) => el('div', { class: 'note' }, text);

function codeBlock({ content, cut }, language) {
  const code = el('code', { class: `language-${language}` });
  code.textContent = content;
  if (content.length <= HIGHLIGHT_LIMIT && language !== 'plaintext' && window.hljs?.getLanguage(language)) window.hljs.highlightElement(code);
  const box = document.createDocumentFragment();
  if (cut) box.append(cutNote('This file is big. Only the first part is shown. Download it to see everything.'));
  box.append(content ? el('pre', { class: 'code-block', tabindex: '0' }, code) : el('div', { class: 'state' }, 'This file is empty.'));
  return box;
}

function media(data, path) {
  const box = el('div', { class: 'media' });
  const failed = (text) => () => box.replaceChildren(message(text, path));
  if (data.type === 'image') box.append(el('img', { src: data.url, alt: data.name, onerror: failed('This picture could not be shown. The file may be damaged.') }));
  else {
    const player = el(data.type, { src: data.url, controls: true, preload: 'metadata', playsinline: '' });
    player.addEventListener('error', failed(`This browser cannot play this ${data.type}. Download it and open it in a player such as VLC.`));
    // Some videos play only their sound, because the browser does not know the picture format.
    player.addEventListener('loadedmetadata', () => {
      if (data.type === 'video' && !player.videoWidth) box.prepend(cutNote('This browser can play only the sound of this video. Download it to see the picture.'));
    });
    box.append(player);
  }
  return box;
}

function documentView(data) {
  const box = el('div', { class: data.paper ? 'doc paper' : 'doc' });
  if (data.cut) box.append(cutNote('This file is big. Only the first part is shown. Download it to see everything.'));
  box.append(cleanHtml(data.html, data.folder));
  if (!box.textContent.trim() && !box.querySelector('img')) box.append(el('p', {}, 'This document is empty.'));
  box.querySelectorAll('pre code[class]').forEach((c) => { if (c.textContent.length <= HIGHLIGHT_LIMIT && window.hljs?.getLanguage(c.className.slice(9))) window.hljs.highlightElement(c); });
  box.querySelectorAll('table').forEach((t) => { const w = el('div', { class: 'scroll-x' }); t.replaceWith(w); w.append(t); });
  return box;
}

function tables(data) {
  const box = el('div', { class: 'tables' });
  if (!data.sheets.length) return el('div', { class: 'state' }, 'There is no table in this file.');
  const show = (sheet) => {
    const letter = (n) => (n < 26 ? '' : String.fromCharCode(64 + Math.floor(n / 26))) + String.fromCharCode(65 + (n % 26));
    const width = sheet.rows.reduce((n, r) => Math.max(n, r.length), 0);
    const cell = (v = '') => el('td', { class: /^-?[\d,]+(\.\d+)?%?$/.test(v) ? 'number' : null }, v);
    const table = el('table', {},
      el('thead', {}, el('tr', {}, el('th', {}), ...Array.from({ length: width }, (_, i) => el('th', { scope: 'col' }, letter(i))))),
      el('tbody', {}, sheet.rows.map((r, i) => el('tr', {}, el('th', { scope: 'row' }, String(i + 1)), ...Array.from({ length: width }, (_, c) => cell(r[c]))))));
    view.replaceChildren(
      ...(sheet.more ? [cutNote(`Only the first ${sheet.rows.length.toLocaleString()} rows are shown. Download the file to see everything.`)] : []),
      width ? el('div', { class: 'grid', tabindex: '0' }, table) : el('div', { class: 'state' }, 'This sheet is empty.'));
  };
  const view = el('div', { class: 'sheet' });
  if (data.sheets.length > 1) box.append(tabs(data.sheets.map((s) => s.name), (i) => show(data.sheets[i])));
  box.append(view);
  show(data.sheets[0]);
  return box;
}

function zipList(data) {
  const shown = data.files.length;
  return el('div', { class: 'zip' },
    el('p', { class: 'note' }, `${data.total.toLocaleString()} file${data.total === 1 ? '' : 's'}, ${formatBytes(data.bytes)} when unpacked.${data.total > shown ? ` The first ${shown.toLocaleString()} are shown.` : ''}`),
    el('ul', {}, data.files.map((f) => el('li', {}, el('span', { class: 'zip-name' }, f.name), el('span', { class: 'zip-size' }, formatBytes(f.size))))));
}

/** A row of buttons where one is active. */
function tabs(names, onpick) {
  const buttons = names.map((name, i) => el('button', { type: 'button', 'aria-pressed': String(i === 0), onclick: () => { row.pick(i); onpick(i); } }, name));
  const row = el('div', { class: 'tabs' }, buttons);
  row.pick = (i) => buttons.forEach((b, n) => b.setAttribute('aria-pressed', String(n === i)));
  return row;
}

/** Preview and Source next to each other. `live` makes the preview. */
function withSource(data, live) {
  const view = el('div', { class: 'live' });
  const status = el('span', { class: 'live-status', role: 'status' });
  const source = () => view.replaceChildren(codeBlock(data.source, data.language));
  const preview = () => {
    status.textContent = '';
    view.replaceChildren(live((reason) => { // it did not work: show the code and say why
      row.pick(1);
      source();
      status.textContent = `Preview is not possible, so this is the code. ${reason}`;
    }));
  };
  const row = tabs(['Preview', 'Source'], (i) => { status.textContent = ''; (i ? source : preview)(); });
  preview();
  return [el('div', { class: 'live-bar' }, row, status), view];
}

function jsxFrame(data, failed) {
  const frame = el('iframe', { src: '/jsx-frame.html', sandbox: 'allow-scripts', title: 'Preview' });
  const timer = setTimeout(() => { removeEventListener('message', listen); failed('It took too long to start.'); }, 20000);
  function listen(e) {
    if (e.source !== frame.contentWindow || !e.data) return;
    if (e.data.ready) frame.contentWindow.postMessage({ code: data.source.content, typescript: data.typescript }, '*');
    if (e.data.done) clearTimeout(timer);
    if (e.data.error) { clearTimeout(timer); removeEventListener('message', listen); if (frame.isConnected) failed(e.data.error); }
  }
  addEventListener('message', listen);
  return frame;
}

/** Gives the parts to show, and whether they need the whole window. */
function render(data, path) {
  switch (data.type) {
    case 'image': case 'video': case 'audio': return { parts: [media(data, path)] };
    // Phones cannot show a PDF inside a page. The address itself works everywhere.
    case 'pdf': return navigator.pdfViewerEnabled === false
      ? { parts: [el('div', { class: 'state' }, el('div', { class: 'glyph' }, 'PDF'), el('p', {}, 'Open the PDF with the viewer of this device.'), el('a', { class: 'btn btn-primary', href: data.url }, 'Open PDF'))] }
      : { full: true, parts: [el('iframe', { src: data.url, title: data.name })] };
    // allow-same-origin is left out on purpose: the page runs, but it cannot reach your other files.
    case 'html': return { full: true, parts: withSource(data, () => el('iframe', { src: data.url, sandbox: 'allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-modals allow-downloads', title: data.name })) };
    case 'jsx': return { full: true, parts: withSource(data, (failed) => jsxFrame(data, failed)) };
    case 'document': return { parts: data.source ? withSource(data, () => documentView(data)) : [documentView(data)] };
    case 'tables': return { wide: true, parts: data.source ? withSource(data, () => tables(data)) : [tables(data)] };
    case 'code': return { parts: [codeBlock(data, data.language)] };
    case 'zip': return { parts: [zipList(data)] };
    default: return { parts: [message(data.reason || 'Browsers cannot show this kind of file. Download it to open it.', path)] };
  }
}
