const AppError = require('../utils/AppError');

const DB_CONNECTION_ERROR_CODES = new Set([
  'ECONNREFUSED',
  'ETIMEDOUT',
  'ENOTFOUND',
  'ECONNRESET',
  'PROTOCOL_CONNECTION_LOST',
  'PROTOCOL_ENQUEUE_AFTER_FATAL_ERROR',
  'ER_CON_COUNT_ERROR',
  'ER_ACCESS_DENIED_ERROR',
]);

function notFoundHandler(req, res, next) {
  if (req.originalUrl.startsWith('/api')) {
    return next(new AppError(`API route not found: ${req.method} ${req.originalUrl}`, 404));
  }
  return res.status(404).send('Page not found');
}

function errorHandler(err, _req, res, _next) {
  let statusCode = err.statusCode || err.status || 500;
  let message = err.isOperational ? err.message : 'Internal server error.';
  let details = err.isOperational && err.details ? err.details : null;

  // Malformed JSON request payload from express.json()
  if (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400)) {
    statusCode = 400;
    message = 'Invalid JSON payload in request body.';
    details = null;
  } else if (err.type === 'entity.too.large') {
    statusCode = 413;
    message = 'Request payload is too large.';
    details = null;
  } else if (err.code === 'ER_DUP_ENTRY') {
    statusCode = 409;
    message = 'A record with this unique value already exists.';
    details = null;
  } else if (
    err.code === 'ER_NO_REFERENCED_ROW_2' ||
    err.code === 'ER_ROW_IS_REFERENCED_2' ||
    err.code === 'ER_NO_REFERENCED_ROW' ||
    err.code === 'ER_ROW_IS_REFERENCED'
  ) {
    statusCode = 400;
    message = 'Referenced record does not exist or is currently in use.';
    details = null;
  } else if (err.code === 'ER_CHECK_CONSTRAINT_VIOLATED') {
    statusCode = 400;
    message = 'Request data violates a database constraint.';
    details = null;
  } else if (
    err.code === 'ER_DATA_TOO_LONG' ||
    err.code === 'ER_TRUNCATED_WRONG_VALUE' ||
    err.code === 'ER_TRUNCATED_WRONG_VALUE_FOR_FIELD' ||
    err.code === 'ER_BAD_NULL_ERROR'
  ) {
    statusCode = 400;
    message = 'One or more fields have an invalid format or exceed maximum length.';
    details = null;
  } else if (DB_CONNECTION_ERROR_CODES.has(err.code)) {
    statusCode = 503;
    message = 'Database service is temporarily unavailable.';
    details = null;
  } else if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
    statusCode = 401;
    message = 'Invalid or expired authentication token.';
    details = null;
  }

  if (statusCode >= 500) {
    const safeCode = err.code ? ` (${err.code})` : '';
    console.error(`[Server Error]${safeCode}: ${err.message || 'Unexpected error'}`);
    if (statusCode !== 503) {
      message = 'Internal server error.';
    }
    details = null;
  }

  const payload = {
    success: false,
    message,
  };

  if (details) {
    payload.details = details;
  }

  res.status(statusCode).json(payload);
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
