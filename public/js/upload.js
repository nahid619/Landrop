// Every file goes in pieces of 8 MB. Each piece says where it belongs in the file. When the Wi-Fi
// drops, the upload waits, asks the computer how much it has, and continues from exactly there.
const Upload = (function upload() {
  const PIECE = 8 * 1024 * 1024;
  const AT_ONCE = 2;
  const TRIES = 8;

  const input = document.getElementById('fileInput');
  const box = document.getElementById('uploads');
  const hint = document.getElementById('dropHint');
  const notice = document.getElementById('notice');
  const waiting = [];
  let running = 0;
  let reload;

  const random = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
  const device = (() => {
    try { const id = localStorage.getItem('landrop-device') || random(); localStorage.setItem('landrop-device', id); return id; } catch { return random(); }
  })();

  /** Same file, same folder, same device: same id. That is how an upload finds its pieces again, also after closing the page. */
  function idOf(file, folder) {
    const s = [device, App.share, folder, file.name, file.size, file.lastModified].join('\n');
    const hash = (seed) => {
      let a = 0xdeadbeef ^ seed;
      let b = 0x41c6ce57 ^ seed;
      for (let i = 0; i < s.length; i += 1) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
      a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
      b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
      return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
    };
    return `${hash(1)}-${hash(2)}-${file.size.toString(36)}`;
  }

  function say(text) { notice.textContent = text; notice.hidden = !text; }

  class Job {
    constructor(file, folder) {
      this.file = file;
      this.folder = folder;
      this.query = new URLSearchParams({ uploadId: idOf(file, folder), run: random(), share: App.share, name: file.name, size: file.size, path: folder });
      this.state = 'waiting';
      this.fill = el('div', { class: 'fill' });
      this.status = el('span', { class: 'up-status' }, 'Waiting');
      this.again = el('button', { type: 'button', class: 'link', hidden: true, onclick: () => this.restart() }, 'Continue');
      this.remove = el('button', { type: 'button', class: 'icon-btn small', 'aria-label': `Cancel ${file.name}`, onclick: () => this.cancel() }, '✕');
      this.node = el('div', { class: 'upload' },
        el('div', { class: 'up-line' }, el('span', { class: 'up-name' }, file.name), this.status, this.again, this.remove),
        el('div', { class: 'track' }, this.fill));
      box.append(this.node);
    }

    show(sent, text) {
      const part = this.file.size ? sent / this.file.size : 1;
      this.fill.style.width = `${part * 100}%`;
      this.status.textContent = text || `${Math.floor(part * 100)}% of ${formatBytes(this.file.size)}`;
    }

    restart() { this.again.hidden = true; this.node.classList.remove('failed'); this.status.textContent = 'Waiting'; this.state = 'waiting'; waiting.push(this); next(); }

    cancel() {
      this.state = 'gone';
      this.request?.abort();
      this.wake?.();
      const i = waiting.indexOf(this);
      if (i >= 0) waiting.splice(i, 1);
      this.node.remove();
    }

    fail(text, canContinue) {
      this.state = 'failed';
      this.canContinue = canContinue;
      this.node.classList.add('failed');
      this.status.textContent = text;
      this.again.hidden = !canContinue;
    }

    done(name) {
      this.state = 'done';
      this.node.classList.add('done');
      this.show(this.file.size, name && name !== this.file.name ? `Saved as ${name}` : 'Done');
      setTimeout(() => this.node.remove(), name !== this.file.name ? 8000 : 3000);
      if (this.folder === App.path) { clearTimeout(reload); reload = setTimeout(() => Browser.load(true), 300); }
    }

    /** Waits, but goes on at once when the Wi-Fi is back or the page is opened again. */
    pause(ms) { return new Promise((resolve) => { const t = setTimeout(resolve, ms); this.wake = () => { clearTimeout(t); resolve(); }; }); }

    send(offset) {
      const blob = this.file.slice(offset, offset + PIECE);
      return new Promise((resolve, reject) => {
        const x = new XMLHttpRequest(); // fetch cannot show progress
        this.request = x;
        let alive;
        const watch = () => { clearTimeout(alive); alive = setTimeout(() => x.abort(), 60000); }; // nothing moved for a minute: try again
        x.open('POST', `/api/upload/chunk?${this.query}&offset=${offset}`);
        x.setRequestHeader('Content-Type', 'application/octet-stream');
        x.upload.onprogress = (e) => { watch(); if (this.state === 'running') this.show(offset + Math.min(e.loaded, blob.size)); };
        x.onload = () => {
          let data = {};
          try { data = JSON.parse(x.responseText); } catch { /* handled below */ }
          if (x.status === 200) resolve(data); else reject(Object.assign(new Error(data.error || 'The upload stopped.'), { data, status: x.status }));
        };
        x.onerror = () => reject(Object.assign(new Error('The connection was lost.'), { offline: true }));
        x.onabort = x.onerror;
        x.onloadend = () => clearTimeout(alive);
        watch();
        x.send(blob);
      });
    }

    async run() {
      this.state = 'running';
      let tries = 0;
      let at = null; // null: ask the computer first
      while (this.state === 'running') {
        try {
          if (at === null) {
            const s = await api(`/api/upload/status?${this.query}`);
            if (s.done) return this.done(s.name);
            at = s.received;
            this.show(at);
          }
          const answer = await this.send(at);
          if (this.state !== 'running') return;
          if (answer.done) return this.done(answer.name);
          if (answer.received > at) tries = 0; else tries += 1;
          if (tries > TRIES) return this.fail('The upload stopped.', true);
          at = answer.received;
        } catch (err) {
          if (this.state !== 'running') return;
          if (err.data?.stop) return this.fail(err.message, false);
          // The file itself is gone or was changed on this device.
          try { await this.file.slice(0, 1).arrayBuffer(); } catch { return this.fail('This file cannot be read anymore. Choose it again.', false); }
          tries += 1;
          if (tries > TRIES) return this.fail(err.message, true);
          this.status.textContent = 'Connection lost, trying again…';
          at = null;
          await this.pause(Math.min(1000 * 2 ** (tries - 1), 15000));
        }
      }
    }
  }

  const jobs = new Set();
  function next() {
    while (running < AT_ONCE && waiting.length) {
      const job = waiting.shift();
      running += 1;
      job.run().finally(() => { running -= 1; if (job.state === 'done' || job.state === 'gone') jobs.delete(job); next(); });
    }
  }

  function add(files) {
    say('');
    for (const f of files) { const job = new Job(f, App.path); jobs.add(job); waiting.push(job); }
    next();
  }

  const back = () => jobs.forEach((j) => { if (j.state === 'running') j.wake?.(); else if (j.state === 'failed' && j.canContinue) j.restart(); });
  addEventListener('online', back);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) back(); });
  addEventListener('beforeunload', (e) => { if ([...jobs].some((j) => ['running', 'waiting'].includes(j.state))) e.preventDefault(); });

  document.getElementById('uploadBtn').addEventListener('click', () => input.click());
  input.addEventListener('change', () => { add([...input.files]); input.value = ''; });

  // Drop files anywhere in the window.
  const ready = (e) => !document.getElementById('main').hidden && [...(e.dataTransfer?.types || [])].includes('Files');
  let depth = 0;
  const cover = (on) => { if (!on) depth = 0; else document.getElementById('dropFolder').textContent = App.path.split('/').pop() || App.name; hint.hidden = !on; };
  addEventListener('dragenter', (e) => { if (ready(e)) { depth += 1; cover(true); } });
  addEventListener('dragleave', () => { depth -= 1; if (depth <= 0) cover(false); });
  addEventListener('dragover', (e) => { if (ready(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  addEventListener('drop', (e) => {
    if (!ready(e)) return;
    e.preventDefault();
    cover(false);
    const files = [];
    let folders = 0;
    for (const item of e.dataTransfer.items) {
      if (item.kind !== 'file') continue;
      if (item.webkitGetAsEntry?.()?.isDirectory) folders += 1; else { const f = item.getAsFile(); if (f) files.push(f); }
    }
    add(files);
    if (folders) say('A folder cannot be uploaded as it is. Make a ZIP of it, or open it and select the files.');
  });

  return { add };
}());
