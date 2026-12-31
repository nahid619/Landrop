// Every problem gives a readable JSON answer instead of a stack trace or a page that hangs.
function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  if (err.type === 'request.aborted') return res.destroy(); // the other device went away
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error(`[error] ${req.method} ${req.path}: ${err.message}`);
  res.status(status).json({ ...err.extra, error: status >= 500 && !err.show ? 'Something went wrong on the server.' : err.message });
}

function notFound(req, res) {
  res.status(404).json({ error: 'Not found.' });
}

/** An error with a text for the user. */
function fail(status, message, extra) {
  return Object.assign(new Error(message), { status, show: true, extra });
}

/** Lets async routes throw errors in the normal way. */
const run = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

module.exports = { errorHandler, notFound, fail, run };
