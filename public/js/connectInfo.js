(function connect() {
  const button = document.getElementById('connectBtn');
  const box = document.getElementById('connectPopover');

  function copyButton(text, label) {
    const b = el('button', { type: 'button', class: 'btn' }, label);
    b.addEventListener('click', async () => {
      b.textContent = (await copyText(text)) ? 'Copied' : 'Not possible here, select the address';
      setTimeout(() => { b.textContent = label; }, 2000);
    });
    return b;
  }

  function show({ links, hostnameUrl }) {
    if (!links.length) return box.replaceChildren(el('p', {}, 'This computer is not in a network. Connect it to your Wi-Fi and open this again.'));
    const qr = el('img', { class: 'connect-qr', alt: 'QR code with the address', width: '200', height: '200' });
    const url = el('div', { class: 'connect-url' });
    const copy = el('div', { class: 'connect-copy' });
    const pick = (link) => {
      if (link.qrDataUrl) qr.src = link.qrDataUrl;
      url.textContent = link.url;
      copy.replaceChildren(copyButton(link.url, 'Copy address'));
    };
    pick(links[0]);
    box.replaceChildren(
      el('p', {}, 'Scan this with your phone, or type the address in a browser on the same Wi-Fi.'),
      qr, url, copy,
      el('details', {}, el('summary', {}, 'It does not open?'),
        el('ul', {},
          el('li', {}, 'Both devices must be on the same Wi-Fi. Guest Wi-Fi often blocks it.'),
          el('li', {}, 'If Windows asked about the firewall, LANDrop needs "Private networks" allowed.'),
          ...links.slice(1).map((l) => el('li', {}, 'Try this address: ', el('button', { type: 'button', class: 'link', onclick: () => pick(l) }, l.url))),
          el('li', {}, 'Or by name: ', el('span', { class: 'mono' }, hostnameUrl)))));
  }

  async function open() {
    box.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    if (!box.childNodes.length) box.append(el('p', {}, 'Looking for the address…'));
    try { show(await api('/api/server-info')); } catch (err) { box.replaceChildren(el('p', {}, err.message)); } // asked every time: the address changes with the Wi-Fi
  }
  function close() { box.hidden = true; button.setAttribute('aria-expanded', 'false'); }

  button.addEventListener('click', () => (box.hidden ? open() : close()));
  document.addEventListener('pointerdown', (e) => { if (!box.hidden && !box.contains(e.target) && !button.contains(e.target)) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !box.hidden) { close(); button.focus(); } });
}());
