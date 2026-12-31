(async function start() {
  const path = pathFromAddress();
  const name = path.split('/').pop();
  const content = document.getElementById('pageContent');
  const back = document.getElementById('backLink');
  const parent = parentPath(path);

  document.getElementById('pageTitle').textContent = name || 'No file';
  document.title = `${name || 'Preview'} - LANDrop`;
  document.getElementById('pageDownload').href = downloadLink(path);
  back.href = folderLink(parent);
  document.getElementById('backName').textContent = parent ? parent.split('/').pop() : 'All files';

  try {
    if (!path) throw new Error('There is no file in this address.');
    const data = await api(`/api/preview?path=${encodeURIComponent(path)}`);
    document.getElementById('pageSub').textContent = `${formatBytes(data.size)}, changed ${formatDate(data.modifiedAt)}`;
    const view = render(data, path);
    content.classList.toggle('full', !!view.full);
    content.classList.toggle('wide', !!view.wide);
    content.replaceChildren(...view.parts);
    const target = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (target) target.scrollIntoView();
  } catch (err) {
    document.getElementById('pageDownload').hidden = true;
    content.replaceChildren(el('div', { class: 'state', role: 'alert' }, el('div', { class: 'glyph' }, '!'), el('p', {}, err.message), el('a', { class: 'btn', href: folderLink(parent) }, 'Back to the folder')));
  }
}());
