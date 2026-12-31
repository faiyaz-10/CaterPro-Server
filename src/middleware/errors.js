export function notFound(req, res) {
  res.status(404).json({ message: `Route not found: ${req.method} ${req.originalUrl}` });
}

export function errorHandler(error, req, res, next) {
  console.error(`[${req.method} ${req.originalUrl}]`, error);
  if (res.headersSent) return next(error);
  const status = Number(error.statusCode || error.status) || 500;
  res.status(status).json({
    message: status >= 500 ? 'Something went wrong on our side. Please try again.' : error.message,
    ...(process.env.NODE_ENV !== 'production' && status >= 500 ? { debug: error.message } : {}),
  });
}
