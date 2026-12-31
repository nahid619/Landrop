// Small helpers that every page uses.

/** Makes an element. Text always goes in as text, so a strange file name can never become code. */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key in node && typeof value !== 'string') node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined));
  return node;
}

const joinPath = (folder, name) => (folder ? `${folder}/${name}` : name);
const parentPath = (path) => path.split('/').slice(0, -1).join('/');
const folderLink = (path) => (path ? `/?path=${encodeURIComponent(path)}` : '/');
const previewLink = (path) => `/preview.html?path=${encodeURIComponent(path)}`;
const downloadLink = (path) => `/api/download?path=${encodeURIComponent(path)}`;
const pathFromAddress = () => new URLSearchParams(location.search).get('path') || '';

function formatBytes(bytes) {
  if (bytes === null || bytes === undefined) return '';
  if (bytes < 1024) return `${bytes} B`;
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), 4);
  return `${(bytes / 1024 ** i).toFixed(1)} ${['B', 'KB', 'MB', 'GB', 'TB'][i]}`;
}

function formatDate(iso) {
  const d = new Date(iso);
  const minutes = Math.floor((Date.now() - d) / 60000);
  if (minutes < 0) return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`;
  if (minutes < 14 * 24 * 60) { const n = Math.floor(minutes / 1440); return `${n} day${n === 1 ? '' : 's'} ago`; }
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Asks the server. Always gives an error with a text that can be shown. */
async function api(url, options) {
  let res;
  try { res = await fetch(url, options); } catch { throw Object.assign(new Error('LANDrop does not answer. Is it still running, and are you on the same Wi-Fi?'), { offline: true }); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong.'), { status: res.status, data });
  return data;
}

const postJson = (url, body = {}) => api(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

// The modern copy function only works on https and localhost. LANDrop runs on plain http in your Wi-Fi, so there is an older way too.
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* the older way */ }
  const box = el('textarea', { readonly: '', style: 'position:fixed;left:-9999px' });
  box.value = text;
  document.body.append(box);
  box.select();
  box.setSelectionRange(0, text.length);
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { /* stays false */ }
  box.remove();
  return ok;
}
