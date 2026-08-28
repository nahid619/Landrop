// Central error handler — keeps every route's failure mode consistent:
// a readable JSON error instead of a raw stack trace or a hung request.
function errorHandler(err, req, res, next) {
  console.error(`[error] ${req.method} ${req.originalUrl} —`, err.message);

  if (res.headersSent) {
    return next(err);
  }

  const status = err.status || 500;
  res.status(status).json({
    error: status === 500 ? 'Something went wrong on the server.' : err.message,
  });
}

module.exports = { errorHandler };
