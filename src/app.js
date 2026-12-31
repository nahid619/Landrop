const express = require('express');
const path = require('path');

const { onlyOwnPages, knownHost } = require('./middleware/guard');
const { errorHandler, notFound } = require('./middleware/errorHandler');
const createStateRouter = require('./routes/state');
const createHostRouter = require('./routes/host');
const createFilesRouter = require('./routes/files');
const createPreviewRouter = require('./routes/preview');
const createStreamRouter = require('./routes/stream');
const createUploadRouter = require('./routes/upload');

const PUBLIC = path.join(__dirname, '..', 'public');
// Only our own scripts may run in our own pages. Images may come from anywhere, because Markdown files use them.
const PAGE_RULES = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src * data: blob:; media-src 'self' data: blob:; frame-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'";
// The small window for live JSX runs code from a file. It is cut off from LANDrop: it cannot see your files or change anything.
const JSX_RULES = "sandbox allow-scripts; default-src 'none'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; img-src * data: blob:; font-src * data:; media-src * data: blob:; connect-src *; frame-ancestors 'self'";

function createApp({ share, storageFolder, pickFolder }) {
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin' });
    next();
  });
  app.use(knownHost, onlyOwnPages);
  app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

  app.use('/api', createStateRouter(share));
  app.use('/api/host', createHostRouter(share, { storageFolder, pickFolder }));
  app.use('/api/files', createFilesRouter(share));
  app.use('/api/preview', createPreviewRouter(share));
  app.use('/api', createStreamRouter(share)); // /api/stream, /api/download, /api/page
  app.use('/api/upload', createUploadRouter(share));
  app.use('/api', notFound);

  app.use(express.static(PUBLIC, {
    setHeaders(res, file) {
      res.set('Cache-Control', 'no-cache');
      if (file.endsWith('.html')) res.set('Content-Security-Policy', path.basename(file) === 'jsx-frame.html' ? JSX_RULES : PAGE_RULES);
    },
  }));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
