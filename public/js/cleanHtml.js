// A Markdown or Word file can hide code in it. Only these harmless parts are kept.
const CLEAN_TAGS = new Set('A ABBR B BLOCKQUOTE BR CAPTION CODE COL COLGROUP DD DEL DETAILS DIV DL DT EM FIGCAPTION FIGURE H1 H2 H3 H4 H5 H6 HR I IMG INPUT INS KBD LI MARK OL P PICTURE PRE Q S SAMP SMALL SPAN STRONG SUB SUMMARY SUP TABLE TBODY TD TFOOT TH THEAD TR U UL VAR'.split(' '));
const DROP_TAGS = new Set('SCRIPT STYLE TEMPLATE IFRAME OBJECT EMBED NOSCRIPT SVG MATH TITLE FORM TEXTAREA SELECT BUTTON'.split(' '));
const CLEAN_ATTRIBUTES = new Set(['align', 'alt', 'colspan', 'height', 'open', 'rowspan', 'start', 'title', 'width']);

/**
 * @param {string} html
 * @param {string} folder address of the folder of the file, so its pictures and links work
 */
function cleanHtml(html, folder) {
  const source = new DOMParser().parseFromString(html, 'text/html'); // nothing runs or loads in here
  const ids = new Map();

  const address = (value) => {
    try { return new URL(value, `${location.origin}${folder ? `${folder.replace(/\/$/, '')}/` : '/'}`); } catch { return null; }
  };

  function copy(node, into) {
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) { into.append(child.data); continue; }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const tag = child.tagName.toUpperCase();
      if (DROP_TAGS.has(tag)) continue;
      if (!CLEAN_TAGS.has(tag)) { copy(child, into); continue; }
      const out = document.createElement(tag);
      for (const { name, value } of child.attributes) if (CLEAN_ATTRIBUTES.has(name)) out.setAttribute(name, value);

      if (tag === 'IMG') {
        const src = child.getAttribute('src') || '';
        const url = /^data:image\//i.test(src) ? null : address(src);
        if (!url) { if (!src.startsWith('data:')) continue; out.src = src; } else if (/^https?:$/.test(url.protocol)) out.src = url.href; else continue;
        out.loading = 'lazy';
      } else if (tag === 'INPUT') {
        if (child.getAttribute('type') !== 'checkbox') continue;
        out.type = 'checkbox'; out.disabled = true; out.checked = child.hasAttribute('checked');
      } else if (tag === 'CODE') {
        const lang = /(?:^|\s)(language-[\w-]+)/.exec(child.className);
        if (lang) out.className = lang[1];
      } else if (tag === 'A') {
        const href = child.getAttribute('href') || '';
        const name = child.id || child.getAttribute('name');
        if (name) out.id = `doc-${name}`;
        if (href.startsWith('#')) out.href = `#doc-${decode(href.slice(1))}`;
        else if (href) {
          const url = address(href);
          if (url && url.origin === location.origin && url.pathname.startsWith('/api/page/')) out.href = previewLink(decode(url.pathname.slice(10))); // another file in the shared folder
          else if (url && /^(https?|mailto|tel):$/.test(url.protocol)) { out.href = url.href; out.target = '_blank'; out.rel = 'noopener noreferrer'; }
        }
      }
      copy(child, out);
      if (/^H[1-6]$/.test(tag)) { // links to a heading, the same way as on GitHub
        const base = out.textContent.trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
        const n = ids.get(base) || 0;
        ids.set(base, n + 1);
        out.id = `doc-${base}${n ? `-${n}` : ''}`;
      }
      into.append(out);
    }
  }
  const decode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
  const result = document.createDocumentFragment();
  copy(source.body, result);
  return result;
}
