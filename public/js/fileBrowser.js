// Global-ish shared state, kept simple since this is a small vanilla-JS app.
const AppState = {
  currentPath: '', // relative path from storage root, '' = root
};

const ICONS = {
  folder: '▸', markdown: 'MD', code: '</>', jsx: '⚛', html: '</>', docx: 'DOC',
  pdf: 'PDF', image: 'IMG', video: '▶', audio: '♪', other: '?',
};

function formatBytes(bytes) {
  if (bytes === null || bytes === undefined) return '—';
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

function formatDate(iso) {
  const d = new Date(iso);
  const now = new Date();
  const diffMs = now - d;
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return 'just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHrs = Math.floor(diffMins / 60);
  if (diffHrs < 24) return `${diffHrs}h ago`;
  const diffDays = Math.floor(diffHrs / 24);
  if (diffDays < 14) return `${diffDays}d ago`;
  return d.toLocaleDateString();
}

function renderBreadcrumb(relativePath) {
  const breadcrumbEl = document.getElementById('breadcrumb');
  const parts = relativePath ? relativePath.split('/').filter(Boolean) : [];

  let html = `<span class="crumb ${parts.length === 0 ? 'current' : ''}" data-path="">storage</span>`;
  let accum = '';
  parts.forEach((part, i) => {
    accum = accum ? `${accum}/${part}` : part;
    const isLast = i === parts.length - 1;
    html += `<span class="sep">/</span><span class="crumb ${isLast ? 'current' : ''}" data-path="${accum}">${part}</span>`;
  });

  breadcrumbEl.innerHTML = html;
  breadcrumbEl.querySelectorAll('.crumb').forEach((el) => {
    el.addEventListener('click', () => loadFolder(el.dataset.path));
  });
}

async function loadFolder(relativePath) {
  const listEl = document.getElementById('fileList');
  const footnoteEl = document.getElementById('footnote');
  AppState.currentPath = relativePath;
  renderBreadcrumb(relativePath);

  listEl.innerHTML = `<div class="preview-loading">loading…</div>`;

  try {
    const res = await fetch(`/api/files?path=${encodeURIComponent(relativePath)}`);
    const data = await res.json();

    if (!res.ok) {
      listEl.innerHTML = `<div class="preview-error">${data.error || 'Could not load this folder.'}</div>`;
      return;
    }

    if (data.items.length === 0) {
      listEl.innerHTML = `
        <div class="empty-state">
          <div class="glyph">∅</div>
          <div>This folder is empty.</div>
          <div style="margin-top:4px;font-size:12px;">Upload something to get started.</div>
        </div>`;
      footnoteEl.textContent = '';
      return;
    }

    const folderCount = data.items.filter((i) => i.type === 'folder').length;
    const fileCount = data.items.length - folderCount;
    footnoteEl.textContent = `${folderCount} folder${folderCount !== 1 ? 's' : ''}, ${fileCount} file${fileCount !== 1 ? 's' : ''} · streaming enabled (Range requests)`;

    listEl.innerHTML = data.items.map((item, i) => {
      const iconGlyph = ICONS[item.category] || '?';
      const iconClass = `icon-${item.category}`;
      return `
        <div class="file-row" data-index="${i}" data-type="${item.type}" data-name="${escapeHtml(item.name)}" data-category="${item.category}">
          <div class="file-name-cell">
            <div class="file-icon ${iconClass}">${iconGlyph}</div>
            <div class="file-name">${escapeHtml(item.name)}</div>
          </div>
          <div class="file-meta">${item.type === 'folder' ? '—' : formatBytes(item.size)}</div>
          <div class="file-meta date-col">${formatDate(item.modifiedAt)}</div>
          <div class="row-more">
            ${item.type === 'file' ? '<div class="signal-bar"><span></span><span></span><span></span><span></span><span></span></div>' : ''}
          </div>
        </div>`;
    }).join('');

    listEl.querySelectorAll('.file-row').forEach((row) => {
      row.addEventListener('click', () => {
        const name = row.dataset.name;
        const type = row.dataset.type;
        const category = row.dataset.category;
        const childPath = relativePath ? `${relativePath}/${name}` : name;
        if (type === 'folder') {
          loadFolder(childPath);
        } else if (category === 'video' || category === 'image') {
          openPreview(childPath, name);
        } else {
          window.open(`/preview.html?path=${encodeURIComponent(childPath)}`, '_blank');
        }
      });
    });
  } catch (err) {
    listEl.innerHTML = `<div class="preview-error">Could not reach the server. Is it still running?</div>`;
  }
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
