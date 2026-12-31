const App = { path: '', share: '', name: 'Files', isHost: false };

const ICONS = { folder: '', markdown: 'MD', code: '</>', jsx: 'JSX', html: 'HTM', docx: 'DOC', sheet: 'XLS', table: 'CSV', zip: 'ZIP', pdf: 'PDF', image: 'IMG', video: '▶', audio: '♪', other: '•' };
const IN_PANEL = ['image', 'video'];

const Browser = (function browser() {
  const list = document.getElementById('fileList');
  const header = document.getElementById('listHeader');
  const footnote = document.getElementById('footnote');
  const crumbs = document.getElementById('breadcrumb');
  let last = '';
  let ask = 0;

  function drawCrumbs() {
    const parts = App.path ? App.path.split('/') : [];
    const nodes = [];
    [App.name, ...parts].forEach((name, i) => {
      const path = parts.slice(0, i).join('/');
      if (i) nodes.push(el('span', { class: 'sep', 'aria-hidden': 'true' }, '/'));
      nodes.push(i === parts.length ? el('span', { class: 'crumb current', 'aria-current': 'page' }, name) : el('a', { class: 'crumb', href: folderLink(path), onclick: (e) => follow(e, path) }, name));
    });
    crumbs.replaceChildren(...nodes);
    document.title = parts.length ? `${parts[parts.length - 1]} - LANDrop` : 'LANDrop';
  }

  // A normal click stays on the page. Ctrl, Shift and the middle button do what they always do.
  const normalClick = (e) => e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey;
  function follow(e, path) { if (normalClick(e)) { e.preventDefault(); go(path); } }

  function row(item) {
    const path = joinPath(App.path, item.name);
    const folder = item.type === 'folder';
    const panel = IN_PANEL.includes(item.category);
    return el('a', {
      class: 'file-row',
      href: folder ? folderLink(path) : previewLink(path),
      target: folder || panel ? null : '_blank',
      'data-path': path,
      onclick: (e) => { if (folder) follow(e, path); else if (panel && normalClick(e)) { e.preventDefault(); Panel.open(path, item.name); } },
    },
    el('span', { class: 'file-name-cell' }, el('span', { class: `file-icon icon-${item.category}`, 'aria-hidden': 'true' }, ICONS[item.category] ?? '•'), el('span', { class: 'file-name' }, item.name)),
    el('span', { class: 'file-meta' }, folder ? '' : formatBytes(item.size)),
    el('span', { class: 'file-meta date-col', title: new Date(item.modifiedAt).toLocaleString() }, formatDate(item.modifiedAt)));
  }

  function draw(items) {
    header.hidden = !items.length;
    if (!items.length) {
      list.replaceChildren(el('div', { class: 'state' }, el('div', { class: 'glyph', 'aria-hidden': 'true' }, '∅'), el('p', {}, 'This folder is empty. Drop files here or press Upload.')));
      footnote.textContent = '';
      return;
    }
    const folders = items.filter((i) => i.type === 'folder').length;
    const files = items.length - folders;
    footnote.textContent = [folders && `${folders} folder${folders === 1 ? '' : 's'}`, files && `${files} file${files === 1 ? '' : 's'}`].filter(Boolean).join(', ');
    list.replaceChildren(...items.map(row));
    Panel.mark();
  }

  /** Loads the folder. `quiet`: only draw again when something changed, so the list does not jump. */
  async function load(quiet = false) {
    const mine = ++ask;
    if (!quiet) { last = ''; drawCrumbs(); list.replaceChildren(el('div', { class: 'state' }, 'Loading…')); header.hidden = true; footnote.textContent = ''; }
    try {
      const data = await api(`/api/files?path=${encodeURIComponent(App.path)}`);
      if (mine !== ask) return; // another folder was opened in the meantime
      if (data.share !== App.share) return void startApp(); // the shared folder was changed
      const now = JSON.stringify(data.items);
      if (now === last) return;
      last = now;
      const top = list.scrollTop;
      const focused = document.activeElement?.dataset?.path;
      draw(data.items);
      if (quiet) {
        list.scrollTop = top;
        if (focused) list.querySelector(`[data-path="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
      }
    } catch (err) {
      if (mine !== ask) return;
      if (err.data?.noFolder) return void startApp();
      if (quiet && err.offline) return;
      last = '';
      header.hidden = true;
      footnote.textContent = '';
      list.replaceChildren(el('div', { class: 'state', role: 'alert' }, el('div', { class: 'glyph', 'aria-hidden': 'true' }, '!'), el('p', {}, err.message),
        el('button', { type: 'button', class: 'btn', onclick: () => (err.status === 404 && App.path ? go(parentPath(App.path)) : load()) }, err.status === 404 && App.path ? 'Go to the folder above' : 'Try again')));
    }
  }

  function go(path, remember = true) {
    App.path = path;
    if (remember) history.pushState(null, '', folderLink(path));
    Panel.close();
    return load();
  }
  addEventListener('popstate', () => { if (!document.getElementById('main').hidden) go(pathFromAddress(), false); });

  return { go, load };
}());
