// Runs inside the small cut-off window that shows a .jsx or .tsx file live.
(function frame() {
  const tell = (m) => parent.postMessage(m, '*');
  const readable = (e) => String((e && e.message) || e).replace(/^\/?file\.\w+: /, '').split('\n')[0];
  let shown = false;
  const failed = (e) => tell({ error: readable(e) });
  addEventListener('error', (e) => { if (!shown) failed(e.error || e.message); });

  const R = window.React;
  const jsx = (type, props, key) => R.createElement(type, key === undefined ? props : { ...props, key });
  const modules = {
    react: R,
    'react-dom': window.ReactDOM,
    'react-dom/client': window.ReactDOM,
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: R.Fragment },
  };
  function load(name) {
    if (modules[name]) return modules[name];
    if (/\.(css|scss|sass|less)$/.test(name)) return {}; // styles are skipped
    throw new Error(`The file needs "${name}", and only react works without a build step.`);
  }

  class Safe extends R.Component {
    constructor(props) { super(props); this.state = { broken: false }; }

    static getDerivedStateFromError() { return { broken: true }; }

    componentDidCatch(e) { failed(e); }

    componentDidMount() { if (!this.state.broken) { shown = true; tell({ done: true }); } }

    render() { return this.state.broken ? null : this.props.children; }
  }

  addEventListener('message', (e) => {
    if (e.source !== parent || !e.data || typeof e.data.code !== 'string') return;
    try {
      const { code } = window.Babel.transform(e.data.code, {
        filename: e.data.typescript ? 'file.tsx' : 'file.jsx',
        sourceType: 'module',
        presets: [['react', { runtime: 'classic' }], ...(e.data.typescript ? ['typescript'] : [])],
        plugins: ['transform-modules-commonjs'],
      });
      const module = { exports: {} };
      new Function('require', 'module', 'exports', 'React', 'ReactDOM', 'process', code)(load, module, module.exports, R, window.ReactDOM, { env: { NODE_ENV: 'production' } });
      const all = module.exports;
      // The default export, or else the first one that looks like a component.
      const isPart = (v) => typeof v === 'function' || (v && typeof v === 'object' && v.$$typeof);
      const Part = isPart(all.default) ? all.default : Object.entries(all).filter(([k, v]) => /^[A-Z]/.test(k) && isPart(v)).map(([, v]) => v)[0];
      const root = document.getElementById('root');
      if (!Part) {
        if (root.childNodes.length) { shown = true; tell({ done: true }); return; } // the file has drawn itself
        throw new Error('The file has no "export default" component.');
      }
      window.ReactDOM.createRoot(root).render(R.isValidElement(Part) ? R.createElement(Safe, null, Part) : R.createElement(Safe, null, R.createElement(Part)));
    } catch (err) { failed(err); }
  });
  tell({ ready: true });
}());
