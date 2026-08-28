const previewPanel = document.getElementById('previewPanel');
const mainEl = document.getElementById('main');
const previewTitleEl = document.getElementById('previewTitle');
const previewSubEl = document.getElementById('previewSub');
const previewBodyEl = document.getElementById('previewBody');
const downloadBtn = document.getElementById('downloadBtn');

async function openPreview(relativePath, displayName) {
  document.querySelectorAll('.file-row').forEach((r) => r.classList.remove('active', 'streaming'));
  const activeRow = [...document.querySelectorAll('.file-row')].find((r) => {
    const name = r.dataset.name;
    const childPath = AppState.currentPath ? `${AppState.currentPath}/${name}` : name;
    return childPath === relativePath;
  });
  if (activeRow) activeRow.classList.add('active');

  previewTitleEl.textContent = displayName;
  previewSubEl.textContent = 'loading…';
  previewBodyEl.innerHTML = `<div class="preview-loading">fetching preview…</div>`;
  downloadBtn.href = `/api/download?path=${encodeURIComponent(relativePath)}`;

  previewPanel.classList.add('open');
  mainEl.classList.add('shifted');

  try {
    const res = await fetch(`/api/preview?path=${encodeURIComponent(relativePath)}`);
    const data = await res.json();

    if (!res.ok) {
      previewBodyEl.innerHTML = `<div class="preview-error">${data.error || 'Could not load preview.'}</div>`;
      previewSubEl.textContent = '';
      return;
    }

    previewSubEl.textContent = relativePath;

    if (data.type === 'image') {
      previewBodyEl.innerHTML = `<div class="media-preview"><img src="${data.streamUrl}" alt="preview"></div>`;
    } else if (data.type === 'video') {
      previewBodyEl.innerHTML = `<div class="media-preview"><video src="${data.streamUrl}" controls preload="metadata"></video></div>
        <div class="preview-loading" style="text-align:left;padding:10px 0 0;">streaming via HTTP range requests — playback starts immediately, seeking jumps straight to that point</div>`;
      if (activeRow) activeRow.classList.add('streaming');
    } else {
      previewBodyEl.innerHTML = `<div class="preview-error">This file type opens in a new tab.</div>`;
    }
  } catch (err) {
    previewBodyEl.innerHTML = `<div class="preview-error">Could not reach the server.</div>`;
  }
}

document.getElementById('closePreview').addEventListener('click', () => {
  previewPanel.classList.remove('open');
  mainEl.classList.remove('shifted');
  document.querySelectorAll('.file-row').forEach((r) => r.classList.remove('active', 'streaming'));
  setTimeout(() => { previewBodyEl.innerHTML = ''; }, 280);
});

// ---------- Resizable panel ----------
function computePanelWidth(pointerClientX, windowWidth, minWidth = 320, reserveForFileList = 240) {
  const proposed = windowWidth - pointerClientX;
  const maxWidth = Math.max(windowWidth - reserveForFileList, minWidth);
  return Math.min(Math.max(proposed, minWidth), maxWidth);
}

(function wireResizeHandle() {
  const handle = document.getElementById('resizeHandle');
  if (!handle) return;
  let dragging = false;

  handle.addEventListener('pointerdown', (e) => {
    dragging = true;
    handle.classList.add('dragging');
    mainEl.classList.add('resizing');
    handle.setPointerCapture(e.pointerId);
    e.preventDefault();
  });

  handle.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const width = computePanelWidth(e.clientX, window.innerWidth);
    document.documentElement.style.setProperty('--preview-width', `${width}px`);
  });

  function stopDragging(e) {
    if (!dragging) return;
    dragging = false;
    handle.classList.remove('dragging');
    mainEl.classList.remove('resizing');
    try { handle.releasePointerCapture(e.pointerId); } catch (err) { /* already released */ }
  }
  handle.addEventListener('pointerup', stopDragging);
  handle.addEventListener('pointercancel', stopDragging);
})();
