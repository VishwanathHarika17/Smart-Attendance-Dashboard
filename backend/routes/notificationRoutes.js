const express = require('express');
const notificationController = require('../controllers/notificationController');
const { authenticate } = require('../middleware/authMiddleware');
const { authorizeRoles } = require('../middleware/roleMiddleware');
const { validateIdParam } = require('../middleware/validateMiddleware');

const router = express.Router();

router.use(authenticate, authorizeRoles('admin', 'faculty', 'student'));

router.get('/', notificationController.listNotifications);
router.patch('/read-all', notificationController.markAllNotificationsRead);
router.patch(
  '/:id/read',
  validateIdParam('id'),
  notificationController.markNotificationRead
);

module.exports = router;
