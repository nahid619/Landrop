function getQueryParam(name) {
  return new URLSearchParams(window.location.search).get(name);
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

async function main() {
  const relativePath = getQueryParam('path') || '';
  const displayName = relativePath.split('/').pop() || relativePath;
  const titleEl = document.getElementById('pageTitle');
  const subEl = document.getElementById('pageSub');
  const contentEl = document.getElementById('pageContent');
  const downloadBtn = document.getElementById('pageDownloadBtn');

  titleEl.textContent = displayName;
  subEl.textContent = relativePath;
  downloadBtn.href = `/api/download?path=${encodeURIComponent(relativePath)}`;
  document.title = `${displayName} — LANDrop`;

  if (!relativePath) {
    contentEl.innerHTML = `<div class="preview-error">No file specified.</div>`;
    return;
  }

  try {
    const res = await fetch(`/api/preview?path=${encodeURIComponent(relativePath)}`);
    const data = await res.json();

    if (!res.ok) {
      contentEl.innerHTML = `<div class="preview-error">${data.error || 'Could not load preview.'}</div>`;
      return;
    }

    render(data, contentEl);
  } catch (err) {
    contentEl.innerHTML = `<div class="preview-error">Could not reach the server.</div>`;
  }
}

function render(data, contentEl) {
  const FULL_BLEED_TYPES = ['html', 'jsx', 'pdf'];
  contentEl.classList.toggle('full-bleed', FULL_BLEED_TYPES.includes(data.type));

  switch (data.type) {
    case 'markdown':
      contentEl.innerHTML = `<div class="md-render">${data.html}</div>`;
      break;

    case 'code': {
      const escaped = escapeHtml(data.content);
      contentEl.innerHTML = `<pre class="code-block"><code class="language-${data.language}">${escaped}</code></pre>`;
      if (window.hljs) contentEl.querySelectorAll('code').forEach((b) => window.hljs.highlightElement(b));
      break;
    }

    case 'jsx':
      contentEl.innerHTML = `
        <div class="html-toggle">
          <button class="active" data-mode="rendered">Rendered</button>
          <button data-mode="source">Source</button>
        </div>
        <div class="jsx-preview-status" id="jsxStatus">rendering…</div>
        <div class="media-preview" id="jsxRenderArea"></div>`;
      wireJsxToggle(data.content, data.isTsx, data.language);
      break;

    case 'html':
      contentEl.innerHTML = `
        <div class="html-toggle">
          <button class="active" data-mode="rendered">Rendered</button>
          <button data-mode="source">Source</button>
        </div>
        <div class="media-preview" id="htmlRenderArea">
          <iframe src="${data.streamUrl}" sandbox="allow-scripts allow-same-origin allow-popups allow-forms"></iframe>
        </div>`;
      wireHtmlToggle(data.streamUrl);
      break;

    case 'docx':
      contentEl.innerHTML = `<div class="docx-render">${data.html}</div>`;
      break;

    case 'pdf':
      contentEl.innerHTML = `<div class="media-preview"><iframe src="${data.streamUrl}"></iframe></div>`;
      break;

    case 'audio':
      contentEl.innerHTML = `<div class="media-preview"><audio src="${data.streamUrl}" controls preload="metadata"></audio></div>`;
      break;

    case 'image':
      contentEl.innerHTML = `<div class="media-preview"><img src="${data.streamUrl}" alt="preview"></div>`;
      break;

    case 'video':
      contentEl.innerHTML = `<div class="media-preview"><video src="${data.streamUrl}" controls preload="metadata" style="width:100%;border-radius:6px;"></video></div>`;
      break;

    case 'unsupported':
    default:
      contentEl.innerHTML = `
        <div class="unsupported-state">
          <div class="glyph">?</div>
          <div>${data.reason || 'No inline preview for this file type.'}</div>
          <div style="margin-top:4px;font-size:12px;">Use Download to save it instead.</div>
        </div>`;
      break;
  }
}

function wireHtmlToggle(streamUrl) {
  const area = document.getElementById('htmlRenderArea');
  document.querySelectorAll('.html-toggle button').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.html-toggle button').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      if (btn.dataset.mode === 'rendered') {
        area.innerHTML = `<iframe src="${streamUrl}" sandbox="allow-scripts allow-same-origin allow-popups allow-forms"></iframe>`;
      } else {
        area.innerHTML = `<pre class="code-block" id="htmlSourceBlock">loading source…</pre>`;
        fetch(streamUrl).then((r) => r.text()).then((text) => {
          document.getElementById('htmlSourceBlock').textContent = text;
        });
      }
    });
  });
}

async function wireJsxToggle(source, isTsx, language) {
  const renderArea = document.getElementById('jsxRenderArea');
  const statusEl = document.getElementById('jsxStatus');
  const buttons = document.querySelectorAll('.html-toggle button');

  function showSource() {
    const escaped = escapeHtml(source);
    renderArea.innerHTML = `<pre class="code-block"><code class="language-${language}">${escaped}</code></pre>`;
    if (window.hljs) renderArea.querySelectorAll('code').forEach((b) => window.hljs.highlightElement(b));
  }

  async function showRendered() {
    statusEl.textContent = 'rendering…';
    renderArea.innerHTML = '';
    const result = await renderJsxPreview(renderArea, source, isTsx);
    if (result.ok) {
      statusEl.textContent = "live preview — this file's default-exported component, rendered";
    } else {
      statusEl.textContent = `Couldn't render this live — showing source instead. (${result.reason})`;
      buttons.forEach((b) => b.classList.toggle('active', b.dataset.mode === 'source'));
      showSource();
    }
  }

  buttons.forEach((btn) => {
    btn.addEventListener('click', () => {
      buttons.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      if (btn.dataset.mode === 'rendered') showRendered();
      else showSource();
    });
  });

  await showRendered();
}

document.addEventListener('DOMContentLoaded', main);
