const dropzone = document.getElementById('dropzone');
const fileInput = document.getElementById('fileInput');
const progressListEl = document.getElementById('uploadProgressList');

const CHUNK_SIZE = 8 * 1024 * 1024; // 8MB per chunk
const SIMPLE_UPLOAD_THRESHOLD = 50 * 1024 * 1024; // files under this use the old single-shot path
const MAX_CHUNK_RETRIES = 5;

document.getElementById('toggleUpload').addEventListener('click', () => {
  dropzone.style.display = dropzone.style.display === 'none' ? 'flex' : 'none';
});

document.getElementById('dropzoneBrowse').addEventListener('click', () => fileInput.click());

fileInput.addEventListener('change', () => {
  if (fileInput.files.length) uploadFiles(fileInput.files);
  fileInput.value = '';
});

['dragover', 'dragleave', 'drop'].forEach((evt) => {
  dropzone.addEventListener(evt, (e) => {
    e.preventDefault();
    e.stopPropagation();
    dropzone.classList.toggle('drag-over', evt === 'dragover');
  });
});

dropzone.addEventListener('drop', (e) => {
  const files = e.dataTransfer.files;
  if (files.length) uploadFiles(files);
});

function uploadFiles(fileList) {
  [...fileList].forEach((file) => {
    if (file.size > SIMPLE_UPLOAD_THRESHOLD) {
      uploadFileChunked(file);
    } else {
      uploadFileSimple(file);
    }
  });
}

// ---------- Small files: original single-request upload with byte-level progress ----------
function uploadFileSimple(file) {
  const formData = new FormData();
  formData.append('files', file);
  const targetPath = AppState.currentPath;

  const itemEl = createProgressItem(file.name);
  const fillEl = itemEl.querySelector('.fill');
  const pctEl = itemEl.querySelector('.upct');

  const xhr = new XMLHttpRequest();
  xhr.open('POST', `/api/upload?path=${encodeURIComponent(targetPath)}`);

  xhr.upload.addEventListener('progress', (e) => {
    if (e.lengthComputable) {
      const pct = Math.round((e.loaded / e.total) * 100);
      fillEl.style.width = `${pct}%`;
      pctEl.textContent = `${pct}%`;
    }
  });

  xhr.addEventListener('load', () => {
    if (xhr.status >= 200 && xhr.status < 300) {
      markDone(itemEl, pctEl);
      loadFolder(AppState.currentPath);
    } else {
      let message = 'upload failed';
      try { message = JSON.parse(xhr.responseText).error || message; } catch (e) {}
      markError(itemEl, pctEl, message);
    }
  });

  xhr.addEventListener('error', () => markError(itemEl, pctEl, 'network error'));
  xhr.send(formData);
}

// ---------- Large files: chunked upload with retry + resume ----------
function makeUploadId(file) {
  const raw = `${file.name}::${file.size}::${file.lastModified}`;
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 180);
}

async function uploadFileChunked(file) {
  const targetPath = AppState.currentPath;
  const uploadId = makeUploadId(file);
  const totalChunks = Math.ceil(file.size / CHUNK_SIZE);

  const itemEl = createProgressItem(file.name);
  const fillEl = itemEl.querySelector('.fill');
  const pctEl = itemEl.querySelector('.upct');

  async function run() {
    itemEl.classList.remove('error');

    // Check how much the server already has — lets us resume instead of
    // restarting from byte zero if this file was partially uploaded before
    // (e.g. a previous attempt got interrupted and the tab was reopened).
    let receivedBytes = 0;
    try {
      const statusRes = await fetch(`/api/upload/status?uploadId=${encodeURIComponent(uploadId)}`);
      const statusData = await statusRes.json();
      receivedBytes = statusData.receivedBytes || 0;
    } catch (err) { /* assume 0 and start from the beginning */ }

    let startChunkIndex = Math.floor(receivedBytes / CHUNK_SIZE);
    if (startChunkIndex > 0) {
      pctEl.textContent = `resuming from ${Math.round((receivedBytes / file.size) * 100)}%`;
    }

    for (let i = startChunkIndex; i < totalChunks; i++) {
      const start = i * CHUNK_SIZE;
      const end = Math.min(start + CHUNK_SIZE, file.size);
      const chunkBlob = file.slice(start, end);

      const ok = await uploadChunkWithRetry(chunkBlob, {
        uploadId, chunkIndex: i, totalChunks, fileName: file.name, targetPath,
      }, (attempt) => {
        pctEl.textContent = attempt > 1 ? `retrying chunk ${i + 1}/${totalChunks} (attempt ${attempt})…` : `uploading ${i + 1}/${totalChunks}`;
      });

      if (!ok) {
        markError(itemEl, pctEl, 'upload interrupted — click to retry');
        itemEl.onclick = () => run();
        itemEl.classList.add('retryable');
        return;
      }

      const pct = Math.round((end / file.size) * 100);
      fillEl.style.width = `${pct}%`;
      pctEl.textContent = `${pct}%`;
    }

    markDone(itemEl, pctEl);
    itemEl.classList.remove('retryable');
    itemEl.onclick = null;
    loadFolder(AppState.currentPath);
  }

  run();
}

async function uploadChunkWithRetry(chunkBlob, params, onAttempt) {
  const { uploadId, chunkIndex, totalChunks, fileName, targetPath } = params;
  const url = `/api/upload/chunk?uploadId=${encodeURIComponent(uploadId)}&chunkIndex=${chunkIndex}&totalChunks=${totalChunks}&fileName=${encodeURIComponent(fileName)}&path=${encodeURIComponent(targetPath)}`;

  for (let attempt = 1; attempt <= MAX_CHUNK_RETRIES; attempt++) {
    onAttempt(attempt);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: chunkBlob,
      });
      if (res.ok) return true;
    } catch (err) {
      // network error — fall through to retry with backoff
    }
    if (attempt < MAX_CHUNK_RETRIES) {
      const backoffMs = Math.min(1000 * Math.pow(2, attempt - 1), 16000);
      await new Promise((resolve) => setTimeout(resolve, backoffMs));
    }
  }
  return false;
}

// ---------- Shared progress UI helpers ----------
function createProgressItem(name) {
  const itemEl = document.createElement('div');
  itemEl.className = 'upload-progress-item';
  itemEl.innerHTML = `
    <div class="upn"><span>${escapeHtml(name)}</span><span class="upct">0%</span></div>
    <div class="track"><div class="fill"></div></div>`;
  progressListEl.prepend(itemEl);
  return itemEl;
}

function markDone(itemEl, pctEl) {
  itemEl.classList.add('done');
  pctEl.textContent = 'done';
  setTimeout(() => itemEl.remove(), 2500);
}

function markError(itemEl, pctEl, message) {
  itemEl.classList.add('error');
  pctEl.textContent = message;
}
