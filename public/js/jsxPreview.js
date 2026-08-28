// Converts a single-file JSX/TSX component's source into something that can
// run standalone in a browser with no bundler: strips `import`/`export`
// statements (which have no meaning without a module system) and rewires
// them to plain global references, since React/ReactDOM are loaded as
// vendored <script> tags rather than real ES modules.
//
// This only supports the "single self-contained component" shape described
// in the app's requirements — imports of anything other than react/react-dom
// can't be resolved (there's no bundler here), so those are reported back
// as unsupportedImports and the caller should fall back to a source view.
function prepareJsxForRender(source) {
  const unsupportedImports = [];
  let code = source;

  // Rewrite `import ... from '...'` lines.
  code = code.replace(
    /^[ \t]*import\s+([^;]+?)\s+from\s+['"]([^'"]+)['"];?[ \t]*$/gm,
    (match, clause, moduleName) => {
      if (moduleName === 'react') {
        const namedMatch = clause.match(/\{([^}]*)\}/);
        if (namedMatch) {
          // e.g. `import React, { useState } from 'react'` -> keep the hooks
          return `const {${namedMatch[1]}} = React;`;
        }
        return ''; // plain `import React from 'react'` — React is already global
      }
      if (moduleName === 'react-dom' || moduleName === 'react-dom/client') {
        return ''; // ReactDOM is already global
      }
      unsupportedImports.push(moduleName);
      return `/* unresolved import: ${moduleName} */`;
    }
  );

  // Bare `import 'some-css-or-whatever'` side-effect imports — just drop them.
  code = code.replace(/^[ \t]*import\s+['"][^'"]+['"];?[ \t]*$/gm, '');

  // Strip `export ` from named exports (export const/function/class X ...),
  // leaving plain declarations — we don't need them accessible outside,
  // just not to throw a syntax error in a non-module context.
  code = code.replace(/^export\s+(?!default\b)/gm, '');

  // The default export becomes the thing we actually render.
  const hadDefaultExport = /export\s+default\s+/.test(code);
  code = code.replace(/export\s+default\s+/, 'window.__PreviewComponent = ');

  return { code, unsupportedImports, hadDefaultExport };
}

// Lazy-loads a vendor <script> once and caches the promise, so opening
// multiple JSX previews doesn't re-fetch React/ReactDOM/Babel every time.
const _scriptLoadCache = {};
function loadVendorScript(src) {
  if (_scriptLoadCache[src]) return _scriptLoadCache[src];
  _scriptLoadCache[src] = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Could not load ${src}`));
    document.head.appendChild(script);
  });
  return _scriptLoadCache[src];
}

async function ensureJsxRuntimeLoaded() {
  await Promise.all([
    loadVendorScript('/js/vendor/react.production.min.js'),
    loadVendorScript('/js/vendor/react-dom.production.min.js'),
    loadVendorScript('/js/vendor/babel.min.js'),
  ]);
}

// Builds the full HTML document that runs inside the sandboxed iframe.
// The component's own code runs inside a try/catch and reports success or
// failure back to the parent page via postMessage, since a syntax or
// runtime error in the user's file shouldn't just produce a blank iframe.
function buildJsxPreviewDoc(transpiledCode) {
  const escapedCode = transpiledCode
    .replace(/\\/g, '\\\\')
    .replace(/`/g, '\\`')
    .replace(/\$\{/g, '\\${');

  return `<!DOCTYPE html>
<html><head><style>
  body { margin: 0; padding: 16px; font-family: -apple-system, sans-serif; background: #fff; color: #111; }
</style></head>
<body>
<div id="root"></div>
<script src="/js/vendor/react.production.min.js"><\/script>
<script src="/js/vendor/react-dom.production.min.js"><\/script>
<script>
  try {
    const userCode = \`${escapedCode}\`;
    (0, eval)(userCode);
    const Component = window.__PreviewComponent;
    if (!Component) {
      throw new Error('No default export found — this file needs a single "export default" component to preview.');
    }
    const root = document.getElementById('root');
    if (ReactDOM.createRoot) {
      ReactDOM.createRoot(root).render(React.createElement(Component));
    } else {
      ReactDOM.render(React.createElement(Component), root);
    }
    parent.postMessage({ source: 'landrop-jsx-preview', status: 'ok' }, '*');
  } catch (err) {
    parent.postMessage({ source: 'landrop-jsx-preview', status: 'error', message: err.message }, '*');
  }
<\/script>
</body></html>`;
}

/**
 * Renders a JSX/TSX source string into the given container element.
 * Returns a Promise that resolves with { ok: true } or
 * { ok: false, reason: string } — the caller decides what to show on failure
 * (e.g. falling back to a plain source view).
 */
async function renderJsxPreview(containerEl, source, isTsx) {
  const { code, unsupportedImports, hadDefaultExport } = prepareJsxForRender(source);

  if (!hadDefaultExport) {
    return { ok: false, reason: 'This file has no "export default" component, so there\'s nothing to render.' };
  }
  if (unsupportedImports.length > 0) {
    return { ok: false, reason: `This file imports modules that can't be resolved without a build step (${unsupportedImports.join(', ')}), so it can't be rendered live.` };
  }

  try {
    await ensureJsxRuntimeLoaded();
  } catch (err) {
    return { ok: false, reason: 'Could not load the preview runtime.' };
  }

  let transpiled;
  try {
    const presets = isTsx
      ? [['react', { runtime: 'classic' }], 'typescript']
      : [['react', { runtime: 'classic' }]];
    transpiled = window.Babel.transform(code, { presets, filename: isTsx ? 'component.tsx' : 'component.jsx' }).code;
  } catch (err) {
    return { ok: false, reason: `Couldn't parse this file: ${err.message}` };
  }

  const iframe = document.createElement('iframe');
  iframe.sandbox = 'allow-scripts';
  containerEl.innerHTML = '';
  containerEl.appendChild(iframe);

  // Write the generated document into the iframe directly rather than using
  // the `srcdoc` attribute — more consistently supported across environments
  // and avoids relying on attribute-based content parsing.
  const idoc = iframe.contentWindow.document;
  idoc.open();
  idoc.write(buildJsxPreviewDoc(transpiled));
  idoc.close();

  return new Promise((resolve) => {
    let settled = false;
    const timeout = setTimeout(() => {
      if (!settled) { settled = true; resolve({ ok: false, reason: 'Preview timed out.' }); }
    }, 4000);

    function handleMessage(event) {
      if (!event.data || event.data.source !== 'landrop-jsx-preview') return;
      window.removeEventListener('message', handleMessage);
      clearTimeout(timeout);
      if (settled) return;
      settled = true;
      if (event.data.status === 'ok') {
        resolve({ ok: true });
      } else {
        resolve({ ok: false, reason: event.data.message || 'This component threw an error while rendering.' });
      }
    }
    window.addEventListener('message', handleMessage);
  });
}
