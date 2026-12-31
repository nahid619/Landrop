// The first window: which folder of this computer should be shared?
// Other devices never see it. They get a short message until a folder is chosen.
const Chooser = (function chooser() {
  const box = document.getElementById('chooser');
  let finished = () => {};
  let state = {};

  const error = el('p', { class: 'chooser-error', role: 'alert' });
  const busy = (on) => box.querySelectorAll('button, input').forEach((b) => { b.disabled = on; });

  async function use(path, sure = false) {
    error.textContent = '';
    busy(true);
    try {
      const answer = await postJson('/api/host/folder', { path, sure });
      if (answer.warning) return warn(answer);
      finished(true);
    } catch (err) { busy(false); error.textContent = err.message; }
  }

  function warn({ path, warning }) {
    box.replaceChildren(el('div', { class: 'card' },
      el('h1', {}, 'Share this folder?'),
      el('div', { class: 'folder-path' }, path),
      el('p', { class: 'warning' }, warning),
      el('p', {}, 'It is safer to make one folder only for sharing.'),
      el('div', { class: 'row' },
        el('button', { type: 'button', class: 'btn btn-primary', onclick: () => show() }, 'Choose another folder'),
        el('button', { type: 'button', class: 'btn', onclick: () => use(path, true) }, 'Share it anyway')),
      error));
    error.textContent = '';
    box.querySelector('button').focus();
  }

  async function pickInWindow(button) {
    error.textContent = '';
    const label = button.textContent;
    busy(true);
    button.textContent = 'Choose it in the window that opened…';
    try {
      const { path } = await postJson('/api/host/pick');
      if (path) return use(path);
    } catch (err) {
      error.textContent = err.message;
      if (err.data?.useList) { const list = box.querySelector('details'); if (list) list.open = true; }
    }
    busy(false);
    button.textContent = label;
  }

  function folderList(places) {
    const where = el('div', { class: 'folder-path' });
    const list = el('ul', { class: 'folders' });
    const useThis = el('button', { type: 'button', class: 'btn btn-primary', hidden: true }, 'Share this folder');
    const input = el('input', { type: 'text', placeholder: 'Or paste the path of a folder', 'aria-label': 'Path of a folder', spellcheck: 'false', autocomplete: 'off' });
    let current = null;
    useThis.addEventListener('click', () => use(current));

    const row = (name, onclick, extra = '') => el('li', {}, el('button', { type: 'button', class: extra, onclick }, el('span', { class: 'folder-dot', 'aria-hidden': 'true' }), name));
    function start() {
      current = null; useThis.hidden = true; where.textContent = 'This computer';
      list.replaceChildren(...places.map((p) => row(p.name, () => open(p.path))));
    }
    async function open(path) {
      error.textContent = '';
      try {
        const data = await api(`/api/host/folders?path=${encodeURIComponent(path)}`);
        current = data.path; useThis.hidden = false; where.textContent = data.path;
        list.replaceChildren(
          row('Back', () => (data.parent ? open(data.parent) : start()), 'up'), row('This computer', start, 'up'),
          ...data.folders.map((f) => row(f.name, () => open(f.path))),
          ...(data.folders.length ? [] : [el('li', { class: 'none' }, 'There are no folders inside. You can share this one.')]));
        list.scrollTop = 0;
      } catch (err) { error.textContent = err.message; }
    }
    start();
    return [where, list, el('form', { class: 'path-form', onsubmit: (e) => { e.preventDefault(); if (input.value.trim()) open(input.value); } }, input, el('button', { class: 'btn' }, 'Open')), useThis];
  }

  async function show() {
    error.textContent = '';
    let info = { window: false, places: [] };
    try { info = await api('/api/host/places'); } catch (err) { error.textContent = err.message; }
    const pick = el('button', { type: 'button', class: 'btn btn-primary btn-big' }, 'Choose a folder');
    pick.addEventListener('click', () => pickInWindow(pick));
    const missing = !state.folder && state.missing;
    box.replaceChildren(el('div', { class: 'card' },
      el('h1', {}, state.folder && state.chosen ? 'Change the shared folder' : 'Choose the folder to share'),
      el('p', {}, 'Devices on your Wi-Fi can open and download everything in this folder, and add files to it. Nothing outside it is shared.'),
      missing ? el('p', { class: 'warning' }, `The last folder was not found: ${missing}. If it is on a USB drive, connect the drive and load this page again.`) : null,
      state.folder ? el('div', { class: 'now' }, el('span', {}, 'Shared now'), el('div', { class: 'folder-path' }, state.folder)) : null,
      el('div', { class: 'row' },
        info.window ? pick : null,
        state.folder ? el('button', { type: 'button', class: 'btn btn-big', onclick: () => (state.chosen ? finished(false) : use(state.folder, true)) }, 'Keep this folder') : null),
      error,
      el('details', { open: !info.window }, el('summary', {}, info.window ? 'Choose it in a list instead' : 'Choose it in the list'), ...folderList(info.places))));
    (info.window ? pick : box.querySelector('.folders button'))?.focus();
  }

  return {
    /** Shows the window. `done(changed)` is called after a choice. */
    open(newState, done) { state = newState; finished = (changed) => { box.hidden = true; done(changed); }; box.hidden = false; return show(); },
    wait() {
      box.hidden = false;
      box.replaceChildren(el('div', { class: 'card' }, el('h1', {}, 'Almost ready'), el('p', { role: 'status' }, 'The folder is not chosen yet. Choose it on the computer that runs LANDrop. This page opens by itself after that.')));
    },
    hide() { box.hidden = true; },
  };
}());
