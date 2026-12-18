const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { pool } = require('../config/db');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { isTokenRevoked } = require('../utils/tokenRevocation');

function extractToken(req) {
  let token = req.cookies ? req.cookies[env.jwt.cookieName] : null;
  if (!token && req.headers && req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
    token = req.headers.authorization.slice(7).trim();
  }
  return token;
}

/**
 * Extracts and verifies the JWT token from the HttpOnly cookie (or Bearer header),
 * checks in-memory revocation state, and loads the active user from smart_attendance_db.users.
 */
const authenticate = asyncHandler(async (req, _res, next) => {
  const token = extractToken(req);

  if (!token) {
    throw new AppError('Authentication required. Please log in.', 401);
  }

  let decoded;
  try {
    decoded = jwt.verify(token, env.jwt.secret);
  } catch {
    throw new AppError('Session expired or invalid. Please log in again.', 401);
  }

  if (isTokenRevoked(decoded)) {
    throw new AppError('Session has been invalidated. Please log in again.', 401);
  }

  const [rows] = await pool.query(
    `SELECT id, full_name, email, role, department, registration_number, is_active, created_at
     FROM users
     WHERE id = ?`,
    [decoded.userId]
  );

  if (rows.length === 0) {
    throw new AppError('User account no longer exists.', 401);
  }

  const user = rows[0];
  if (!user.is_active) {
    throw new AppError('Your account has been deactivated. Contact an administrator.', 403);
  }

  req.user = user;
  req.authTokenDecoded = decoded;
  next();
});

module.exports = {
  authenticate,
  extractToken,
};
