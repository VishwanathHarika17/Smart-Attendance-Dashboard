const express = require('express');
const { login, logout, getMe, changePassword } = require('../controllers/authController');
const { authenticate } = require('../middleware/authMiddleware');
const { loginRateLimiter } = require('../middleware/rateLimitMiddleware');
const { requireBodyFields } = require('../middleware/validateMiddleware');

const router = express.Router();

router.post(
  '/login',
  loginRateLimiter,
  requireBodyFields(['email', 'password']),
  login
);
router.post('/logout', logout);
router.get('/me', authenticate, getMe);
router.put(
  '/change-password',
  authenticate,
  requireBodyFields(['currentPassword', 'newPassword']),
  changePassword
);

module.exports = router;
