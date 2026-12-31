// Pictures and videos open next to the list. All other files get their own page.
const Panel = (function panel() {
  const box = document.getElementById('previewPanel');
  const main = document.getElementById('main');
  const body = document.getElementById('previewBody');
  let current = null;
  let timer;

  function mark() {
    document.querySelectorAll('.file-row').forEach((r) => r.classList.toggle('active', r.dataset.path === current));
  }

  async function open(path, name) {
    clearTimeout(timer);
    current = path;
    mark();
    document.getElementById('previewTitle').textContent = name;
    document.getElementById('previewSub').textContent = '';
    document.getElementById('panelDownload').href = downloadLink(path);
    document.getElementById('openFull').href = previewLink(path);
    body.replaceChildren(el('div', { class: 'state' }, 'Opening the file…'));
    box.inert = false;
    box.classList.add('open');
    main.classList.add('shifted');
    try {
      const data = await api(`/api/preview?path=${encodeURIComponent(path)}`);
      if (current !== path) return;
      document.getElementById('previewSub').textContent = formatBytes(data.size);
      body.replaceChildren(...render(data, path).parts);
    } catch (err) {
      if (current === path) body.replaceChildren(el('div', { class: 'state', role: 'alert' }, err.message));
    }
  }

  function close() {
    if (!current) return;
    const row = document.querySelector('.file-row.active');
    const inside = box.contains(document.activeElement);
    current = null;
    mark();
    body.querySelectorAll('video, audio').forEach((v) => v.pause());
    box.classList.remove('open');
    box.inert = true;
    main.classList.remove('shifted');
    if (inside) row?.focus({ preventScroll: true });
    timer = setTimeout(() => body.replaceChildren(), 280); // also stops the download of a video
  }

  document.getElementById('closePreview').addEventListener('click', close);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.getElementById('connectPopover').hidden && !document.fullscreenElement) close(); });

  // Drag the left edge to make the panel wider.
  const handle = document.getElementById('resizeHandle');
  let dragging = false;
  handle.addEventListener('pointerdown', (e) => { dragging = true; handle.setPointerCapture(e.pointerId); document.body.classList.add('resizing'); e.preventDefault(); });
  handle.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const width = Math.min(Math.max(innerWidth - e.clientX, 320), Math.max(innerWidth - 300, 320));
    document.documentElement.style.setProperty('--preview-width', `${width}px`);
  });
  const stop = () => { dragging = false; document.body.classList.remove('resizing'); };
  handle.addEventListener('pointerup', stop);
  handle.addEventListener('pointercancel', stop);

  return { open, close, mark };
}());
