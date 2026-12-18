const AppError = require('../utils/AppError');
const { parsePositiveInt } = require('../utils/validators');

/**
 * Ensures req.body is a JSON object and specified fields are present and non-empty.
 */
function requireBodyFields(fields) {
  return (req, _res, next) => {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return next(new AppError('Request body is required and must be a JSON object.', 400));
    }

    const missing = fields.filter((field) => {
      const value = body[field];
      if (value === undefined || value === null) return true;
      if (Array.isArray(value)) return value.length === 0;
      return String(value).trim() === '';
    });

    if (missing.length > 0) {
      return next(
        new AppError(`Missing required fields: ${missing.join(', ')}.`, 400)
      );
    }
    return next();
  };
}

/**
 * Validates that a named route parameter is a positive integer.
 */
function validateIdParam(paramName = 'id') {
  return (req, _res, next) => {
    try {
      req.params[paramName] = String(parsePositiveInt(req.params[paramName], paramName));
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

module.exports = {
  requireBodyFields,
  validateIdParam,
};
