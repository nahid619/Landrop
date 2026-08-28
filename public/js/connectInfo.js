const connectBtn = document.getElementById('connectBtn');
const connectPopover = document.getElementById('connectPopover');
const connectUrlEl = document.getElementById('connectUrl');
const connectQrEl = document.getElementById('connectQr');
const copyUrlBtn = document.getElementById('copyUrlBtn');
const connectHostnameUrlEl = document.getElementById('connectHostnameUrl');
const copyHostnameUrlBtn = document.getElementById('copyHostnameUrlBtn');

let serverInfoLoaded = false;

async function loadServerInfo() {
  if (serverInfoLoaded) return;
  try {
    const res = await fetch('/api/server-info');
    const data = await res.json();
    connectUrlEl.textContent = data.lanUrl;
    connectHostnameUrlEl.textContent = data.hostnameUrl || 'Not available';
    if (data.qrDataUrl) connectQrEl.src = data.qrDataUrl;
    serverInfoLoaded = true;
  } catch (err) {
    connectUrlEl.textContent = 'Could not load server address.';
    connectHostnameUrlEl.textContent = '—';
  }
}

connectBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  const isOpen = connectPopover.classList.toggle('open');
  if (isOpen) loadServerInfo();
});

document.addEventListener('click', (e) => {
  if (!connectPopover.contains(e.target) && e.target !== connectBtn) {
    connectPopover.classList.remove('open');
  }
});

// navigator.clipboard only exists in "secure contexts" — HTTPS, or
// http://localhost. Since this app is normally reached over plain HTTP on
// a LAN IP, that API is unavailable, so we need a fallback that works
// without it (the old textarea + execCommand trick has no such restriction).
async function copyToClipboard(text) {
  if (window.isSecureContext && navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (err) {
      // fall through to the legacy method below
    }
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch (err) {
    return false;
  }
}

copyUrlBtn.addEventListener('click', async () => {
  const ok = await copyToClipboard(connectUrlEl.textContent);
  copyUrlBtn.textContent = ok ? 'Copied!' : 'Could not copy — select the link manually';
  setTimeout(() => { copyUrlBtn.textContent = 'Copy link'; }, 2000);
});

copyHostnameUrlBtn.addEventListener('click', async () => {
  const ok = await copyToClipboard(connectHostnameUrlEl.textContent);
  copyHostnameUrlBtn.textContent = ok ? 'Copied!' : 'Could not copy — select the link manually';
  setTimeout(() => { copyHostnameUrlBtn.textContent = 'Copy generic link'; }, 2000);
});
