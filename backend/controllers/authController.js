const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { pool } = require('../config/db');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { extractToken } = require('../middleware/authMiddleware');
const {
  generateTokenId,
  revokeToken,
  invalidateUserTokensBefore,
} = require('../utils/tokenRevocation');
const {
  cleanString,
  isValidEmail,
  validatePasswordStrength,
} = require('../utils/validators');

const BCRYPT_ROUNDS = 10;

function getCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.isProduction,
    maxAge: 8 * 60 * 60 * 1000, // 8 hours
  };
}

function issueUserToken(user, issuedAtMs = Date.now()) {
  return jwt.sign(
    {
      userId: user.id,
      role: user.role,
      jti: generateTokenId(),
      issuedAtMs,
    },
    env.jwt.secret,
    { expiresIn: env.jwt.expiresIn }
  );
}

function sanitizeUser(user) {
  return {
    id: user.id,
    fullName: user.full_name,
    email: user.email,
    role: user.role,
    department: user.department || null,
    registrationNumber: user.registration_number,
    isActive: Boolean(user.is_active),
  };
}

const login = asyncHandler(async (req, res) => {
  const email = cleanString(req.body.email).toLowerCase();
  const password = typeof req.body.password === 'string' ? req.body.password : '';

  if (!isValidEmail(email) || !password) {
    throw new AppError('Please provide a valid email and password.', 400);
  }

  const [rows] = await pool.query(
    `SELECT id, full_name, email, password_hash, role, department, registration_number, is_active
     FROM users
     WHERE email = ?`,
    [email]
  );

  if (rows.length === 0) {
    throw new AppError('Invalid email or password.', 401);
  }

  const user = rows[0];
  if (!user.is_active) {
    throw new AppError('Your account is deactivated. Contact an administrator.', 403);
  }

  const isMatch = await bcrypt.compare(password, user.password_hash);
  if (!isMatch) {
    throw new AppError('Invalid email or password.', 401);
  }

  const token = issueUserToken(user);
  res.cookie(env.jwt.cookieName, token, getCookieOptions());

  res.json({
    success: true,
    message: 'Login successful.',
    user: sanitizeUser(user),
  });
});

const logout = asyncHandler(async (req, res) => {
  const token = extractToken(req);
  if (token) {
    try {
      const decoded = jwt.verify(token, env.jwt.secret);
      revokeToken(decoded);
    } catch {
      // Token already invalid/expired; still clear cookie cleanly
    }
  }

  res.clearCookie(env.jwt.cookieName, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.isProduction,
  });

  res.json({
    success: true,
    message: 'Logged out successfully.',
  });
});

const getMe = asyncHandler(async (req, res) => {
  res.json({
    success: true,
    user: sanitizeUser(req.user),
  });
});

const changePassword = asyncHandler(async (req, res) => {
  const currentPassword =
    typeof req.body.currentPassword === 'string' ? req.body.currentPassword : '';
  const newPassword =
    typeof req.body.newPassword === 'string' ? req.body.newPassword : '';

  if (!currentPassword) {
    throw new AppError('Current password is required.', 400);
  }
  validatePasswordStrength(newPassword);

  if (currentPassword === newPassword) {
    throw new AppError('New password must be different from your current password.', 400);
  }

  const [rows] = await pool.query('SELECT password_hash FROM users WHERE id = ?', [
    req.user.id,
  ]);
  if (rows.length === 0) {
    throw new AppError('User account not found.', 404);
  }

  const isMatch = await bcrypt.compare(currentPassword, rows[0].password_hash);
  if (!isMatch) {
    throw new AppError('Current password is incorrect.', 401);
  }

  const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [
    passwordHash,
    req.user.id,
  ]);

  // Revoke current token and invalidate all previously issued tokens for this user
  const cutoffMs = Date.now();
  if (req.authTokenDecoded) {
    revokeToken(req.authTokenDecoded);
  }
  invalidateUserTokensBefore(req.user.id, cutoffMs);

  // Issue a fresh session cookie for the active caller
  const freshToken = issueUserToken(req.user, cutoffMs + 1);
  res.cookie(env.jwt.cookieName, freshToken, getCookieOptions());

  res.json({
    success: true,
    message: 'Password updated successfully.',
  });
});

module.exports = {
  login,
  logout,
  getMe,
  changePassword,
};
